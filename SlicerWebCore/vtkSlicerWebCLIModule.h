/// \file vtkSlicerWebCLIModule.h
/// \brief CLI modules that the application can call: built into it, or loaded from an extension.
///
/// A CLI module is a separate program in desktop Slicer: Slicer writes the chosen nodes to files,
/// runs the program with their paths on its command line, and reads back the files it wrote. A web
/// page cannot start programs, but it does not have to: Slicer already knows how to call a CLI
/// module that is a library rather than a program (a "shared object module"), which is what the
/// modules here are - the same C++ sources, linked into this library.
///
/// This class builds the vtkSlicerCLIModuleLogic for such a module: the module's own XML
/// description, with its type set to SharedObjectModule and its target set to the address of its
/// entry point, which is what vtkSlicerCLIModuleLogic::ApplyTask calls. Registering that logic with
/// the application logic under the module's name is all the C++ that asks for it needs
/// (vtkSlicerCropVolumeLogic looks up "ResampleScalarVectorDWIVolume" that way).
///
/// A CLI module of an extension is such a library too, a file of its own that is loaded when asked
/// for (LoadModuleLibrary): lib<Name>Lib.so, built by SEMMacroBuildCLI of SlicerWeb
/// (cmake/SlicerWebMacroBuildCLI.cmake). Once loaded it is a module as the built-in ones are.

#ifndef __vtkSlicerWebCLIModule_h
#define __vtkSlicerWebCLIModule_h

#include <vtkObject.h>

#include "vtkSlicerWebCoreExport.h"

class vtkSlicerCLIModuleLogic;

class VTK_SLICER_WEB_CORE_EXPORT vtkSlicerWebCLIModule : public vtkObject
{
public:
  static vtkSlicerWebCLIModule* New();
  vtkTypeMacro(vtkSlicerWebCLIModule, vtkObject);
  void PrintSelf(ostream& os, vtkIndent indent) override;

  /// Names of the CLI modules that can be called, separated by semicolons: those built into this
  /// application, then those loaded from libraries.
  static const char* GetModuleNames();

  /// Load the library of a CLI module (lib<Name>Lib.so of an extension) and add the module to
  /// those that can be called. The library has the module's entry point and XML description under
  /// the module's name (<Name>_ModuleEntryPoint, <Name>_XMLModuleDescription).
  /// Returns false, with a warning that says why, if it cannot be loaded or is not such a library.
  /// A module that is already there (built in, or loaded before) is kept, and true is returned.
  static bool LoadModuleLibrary(const char* moduleName, const char* libraryPath);

  /// The logic that runs this module, or nullptr if there is no such module.
  /// The caller owns the logic; it still needs its scene and application logic.
  VTK_NEWINSTANCE
  static vtkSlicerCLIModuleLogic* CreateLogic(const char* moduleName);

  /// The XML the module describes itself with, or nullptr if there is no such module.
  static const char* GetXMLDescription(const char* moduleName);

protected:
  vtkSlicerWebCLIModule();
  ~vtkSlicerWebCLIModule() override;

private:
  vtkSlicerWebCLIModule(const vtkSlicerWebCLIModule&) = delete;
  void operator=(const vtkSlicerWebCLIModule&) = delete;
};

#endif
