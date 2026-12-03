#include "vtkSlicerWebCLIModule.h"

#include <vtkSlicerCLIModuleLogic.h>

#include <ModuleDescription.h>
#include <ModuleDescriptionParser.h>

#include <vtkObjectFactory.h>

#include <dlfcn.h>

#include <cstdio>
#include <string>
#include <vector>

// The modules linked in from Modules/CLI. Each of them declares its entry point and the XML it
// describes itself with under the same names; they are compiled with the module's name in front of
// each, so that several can live in this one library (see Modules/CLI/CMakeLists.txt).
#define SLICERWEB_CLI_MODULE(name)                                                                                     \
  extern "C" int name##_ModuleEntryPoint(int argc, char* argv[]);                                                      \
  extern "C" char name##_XMLModuleDescription[];

SLICERWEB_CLI_MODULE(ResampleScalarVectorDWIVolume)
SLICERWEB_CLI_MODULE(MedianImageFilter)

namespace
{
struct CLIModule
{
  std::string Name;
  int (*EntryPoint)(int argc, char* argv[]);
  const char* XML;
};

/// The modules that can be called: those linked in, then those loaded from libraries
/// (vtkSlicerWebCLIModule::LoadModuleLibrary).
std::vector<CLIModule>& Modules()
{
  static std::vector<CLIModule> modules = {
    { "ResampleScalarVectorDWIVolume", &ResampleScalarVectorDWIVolume_ModuleEntryPoint, ResampleScalarVectorDWIVolume_XMLModuleDescription },
    { "MedianImageFilter", &MedianImageFilter_ModuleEntryPoint, MedianImageFilter_XMLModuleDescription },
  };
  return modules;
}

const CLIModule* FindModule(const char* name)
{
  if (name == nullptr)
  {
    return nullptr;
  }
  for (const CLIModule& module : Modules())
  {
    if (module.Name == name)
    {
      return &module;
    }
  }
  return nullptr;
}
} // namespace

vtkStandardNewMacro(vtkSlicerWebCLIModule);

//----------------------------------------------------------------------------
vtkSlicerWebCLIModule::vtkSlicerWebCLIModule() = default;

//----------------------------------------------------------------------------
vtkSlicerWebCLIModule::~vtkSlicerWebCLIModule() = default;

//----------------------------------------------------------------------------
void vtkSlicerWebCLIModule::PrintSelf(ostream& os, vtkIndent indent)
{
  this->Superclass::PrintSelf(os, indent);
  os << indent << "Modules: " << vtkSlicerWebCLIModule::GetModuleNames() << "\n";
}

//----------------------------------------------------------------------------
const char* vtkSlicerWebCLIModule::GetModuleNames()
{
  static std::string names;
  names.clear();
  for (const CLIModule& module : Modules())
  {
    names += (names.empty() ? "" : ";");
    names += module.Name;
  }
  return names.c_str();
}

//----------------------------------------------------------------------------
bool vtkSlicerWebCLIModule::LoadModuleLibrary(const char* moduleName, const char* libraryPath)
{
  if (moduleName == nullptr || libraryPath == nullptr || moduleName[0] == 0)
  {
    vtkGenericWarningMacro("LoadModuleLibrary: a module name and the path of its library are needed");
    return false;
  }
  if (FindModule(moduleName) != nullptr)
  {
    return true;
  }
  // The library stays loaded: the module's entry point and description are used from now on
  void* library = dlopen(libraryPath, RTLD_NOW | RTLD_LOCAL);
  if (library == nullptr)
  {
    const char* reason = dlerror();
    vtkGenericWarningMacro("The library of the CLI module " << moduleName << " could not be loaded (" << libraryPath
                                                            << "): " << (reason ? reason : "no reason given"));
    return false;
  }
  // The names the module is compiled with (cmake/SlicerWebMacroBuildCLI.cmake)
  const std::string name = moduleName;
  void* entryPoint = dlsym(library, (name + "_ModuleEntryPoint").c_str());
  void* description = dlsym(library, (name + "_XMLModuleDescription").c_str());
  if (entryPoint == nullptr || description == nullptr)
  {
    vtkGenericWarningMacro(<< libraryPath << " is not the library of the CLI module " << moduleName << ": it has no " << name
                           << (entryPoint == nullptr ? "_ModuleEntryPoint" : "_XMLModuleDescription"));
    dlclose(library);
    return false;
  }
  Modules().push_back({ name, reinterpret_cast<int (*)(int, char*[])>(entryPoint), static_cast<const char*>(description) });
  return true;
}

//----------------------------------------------------------------------------
const char* vtkSlicerWebCLIModule::GetXMLDescription(const char* moduleName)
{
  const CLIModule* module = FindModule(moduleName);
  return module ? module->XML : nullptr;
}

//----------------------------------------------------------------------------
vtkSlicerCLIModuleLogic* vtkSlicerWebCLIModule::CreateLogic(const char* moduleName)
{
  const CLIModule* module = FindModule(moduleName);
  if (module == nullptr)
  {
    vtkGenericWarningMacro("No CLI module named " << (moduleName ? moduleName : "(none)")
                                                  << " is built into this application or loaded from a library");
    return nullptr;
  }

  ModuleDescription description;
  ModuleDescriptionParser parser;
  if (parser.Parse(std::string(module->XML), description) != 0)
  {
    vtkGenericWarningMacro("The description of " << moduleName << " could not be read");
    return nullptr;
  }

  // What tells vtkSlicerCLIModuleLogic::ApplyTask to call the module rather than start a program:
  // the type, and the entry point's address in the target, which it reads back with "slicer:%p".
  description.SetType("SharedObjectModule");
  char target[64] = { 0 };
  snprintf(target, sizeof(target), "slicer:%p", reinterpret_cast<void*>(module->EntryPoint));
  description.SetTarget(target);

  vtkSlicerCLIModuleLogic* logic = vtkSlicerCLIModuleLogic::New();
  logic->SetDefaultModuleDescription(description);
  // A module that runs in the process would normally be handed its volumes in memory, through the
  // MRMLIDImageIO reader that understands a "slicer:<scene>#<node id>" file name. That reader is
  // part of the desktop application and is not built here, so the nodes travel as files in the
  // temporary directory instead, exactly as they do for a module that is a separate program.
  logic->SetAllowInMemoryTransfer(0);
  return logic;
}
