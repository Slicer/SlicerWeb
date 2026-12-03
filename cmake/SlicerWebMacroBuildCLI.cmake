# CLI modules of extensions, built for SlicerWeb (SEMMacroBuildCLI of SlicerExecutionModel, and
# Slicer's slicerMacroBuildCLI, which calls it).
#
# A CLI module is a program in desktop Slicer, and a web page cannot start programs. Desktop Slicer
# can also load a CLI module as a library and call its entry point, and that is what is built here:
# lib<Name>Lib.so, the same sources and the same generated command line parser as on the desktop, a
# WebAssembly side module installed where desktop Slicer installs CLI modules (lib/Slicer-X.Y/
# cli-modules), with the module's XML description beside it. The application loads it and runs it
# through vtkSlicerCLIModuleLogic (SlicerWebCore/vtkSlicerWebCLIModule), in a worker when it is run
# from its panel. The program itself is not built.
#
# The command line parser (<Name>CLP.h) is written by GenerateCLP from the XML description. That
# program runs on the machine doing the build: scripts/stages/12-sem-compiletools.sh builds it.
#
# Every CLI module defines the same few names (its entry point, its XML description, its logo). In
# one WebAssembly program they must not be taken for each other, so each is compiled with the
# module's name in front of them, as the CLI modules built into the application are
# (Modules/CLI/CMakeLists.txt): <Name>_ModuleEntryPoint, <Name>_XMLModuleDescription.

set(SlicerWeb_CLI_MODULE_SYMBOLS
  ModuleEntryPoint XMLModuleDescription GetXMLModuleDescription GetModuleLogo
  ModuleLogoWidth ModuleLogoHeight ModuleLogoPixelSize ModuleLogoLength ModuleLogoImage
  splitString splitFilenames)

function(SEMMacroBuildCLI)
  set(options EXECUTABLE_ONLY NO_INSTALL VERBOSE DISABLE_DEFAULT_CXX_FILE)
  set(oneValueArgs NAME LOGO_HEADER FOLDER CLI_XML_FILE CLI_LIBRARY_WRAPPER_CXX CLI_SHARED_LIBRARY_WRAPPER_CXX
    RUNTIME_OUTPUT_DIRECTORY LIBRARY_OUTPUT_DIRECTORY ARCHIVE_OUTPUT_DIRECTORY
    INSTALL_RUNTIME_DESTINATION INSTALL_LIBRARY_DESTINATION INSTALL_ARCHIVE_DESTINATION)
  set(multiValueArgs ADDITIONAL_SRCS TARGET_LIBRARIES LINK_DIRECTORIES INCLUDE_DIRECTORIES)
  cmake_parse_arguments(MY "${options}" "${oneValueArgs}" "${multiValueArgs}" ${ARGN})
  if(NOT MY_NAME)
    message(FATAL_ERROR "SEMMacroBuildCLI: NAME is mandatory")
  endif()
  if(NOT SlicerWeb_GENERATECLP_EXECUTABLE OR NOT EXISTS "${SlicerWeb_GENERATECLP_EXECUTABLE}")
    message(FATAL_ERROR "CLI module ${MY_NAME}: GenerateCLP, which writes its command line parser, is not built "
                        "(SlicerWeb_GENERATECLP_EXECUTABLE: \"${SlicerWeb_GENERATECLP_EXECUTABLE}\"). "
                        "Build it and Slicer again: build 12-sem-compiletools 50-slicer")
  endif()

  # The XML description: named, or <Name>.xml in the source or the build directory (one that is generated)
  if(MY_CLI_XML_FILE)
    set(_xml "${MY_CLI_XML_FILE}")
  else()
    set(_xml "${CMAKE_CURRENT_SOURCE_DIR}/${MY_NAME}.xml")
    if(NOT EXISTS "${_xml}")
      set(_xml "${CMAKE_CURRENT_BINARY_DIR}/${MY_NAME}.xml")
    endif()
  endif()
  if(NOT EXISTS "${_xml}")
    message(FATAL_ERROR "CLI module ${MY_NAME}: its XML description was not found (${_xml})")
  endif()

  # The command line parser, generated from the XML
  set(_clp "${CMAKE_CURRENT_BINARY_DIR}/${MY_NAME}CLP.h")
  set(_logo_arguments)
  set(_logo_dependency)
  if(MY_LOGO_HEADER AND EXISTS "${MY_LOGO_HEADER}")
    set(_logo_arguments --logoFiles "${MY_LOGO_HEADER}")
    set(_logo_dependency "${MY_LOGO_HEADER}")
  endif()
  add_custom_command(
    OUTPUT "${_clp}"
    COMMAND "${SlicerWeb_GENERATECLP_EXECUTABLE}" ${_logo_arguments} --InputXML "${_xml}" --OutputCxx "${_clp}"
    DEPENDS "${_xml}" "${SlicerWeb_GENERATECLP_EXECUTABLE}" ${_logo_dependency}
    COMMENT "Generating the command line parser of the CLI module ${MY_NAME}"
    VERBATIM)

  set(_sources ${MY_ADDITIONAL_SRCS})
  if(NOT MY_DISABLE_DEFAULT_CXX_FILE)
    list(APPEND _sources ${MY_NAME}.cxx)
  endif()
  if(MY_LINK_DIRECTORIES)
    link_directories(${MY_LINK_DIRECTORIES})
  endif()
  add_library(${MY_NAME}Lib SHARED ${_sources} "${_clp}")
  # main=ModuleEntryPoint makes the module's main() the entry point that is called, as
  # SEMMacroBuildCLI of SlicerExecutionModel does for the library of a CLI module
  set(_definitions main=ModuleEntryPoint)
  foreach(_symbol IN LISTS SlicerWeb_CLI_MODULE_SYMBOLS)
    list(APPEND _definitions ${_symbol}=${MY_NAME}_${_symbol})
  endforeach()
  target_compile_definitions(${MY_NAME}Lib PRIVATE ${_definitions})
  target_include_directories(${MY_NAME}Lib PRIVATE
    ${CMAKE_CURRENT_BINARY_DIR}                       # the generated command line parser
    ${CMAKE_CURRENT_SOURCE_DIR}
    ${MY_INCLUDE_DIRECTORIES}
    ${SlicerExecutionModel_INCLUDE_DIRS}              # ModuleProcessInformation.h and tclap
    ${SlicerExecutionModel_EXTRA_INCLUDE_DIRECTORIES} # Slicer's Base/CLI: itkPluginUtilities.h, the filter watchers
    )
  if(MY_TARGET_LIBRARIES)
    target_link_libraries(${MY_NAME}Lib PRIVATE ${MY_TARGET_LIBRARIES})
  endif()
  set_target_properties(${MY_NAME}Lib PROPERTIES
    LIBRARY_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/${Slicer_CLIMODULES_LIB_DIR}"
    LABELS ${MY_NAME})

  if(NOT MY_NO_INSTALL)
    install(TARGETS ${MY_NAME}Lib LIBRARY DESTINATION ${Slicer_INSTALL_CLIMODULES_LIB_DIR} COMPONENT RuntimeLibraries)
    install(FILES "${_xml}" DESTINATION ${Slicer_INSTALL_CLIMODULES_LIB_DIR} COMPONENT RuntimeLibraries RENAME ${MY_NAME}.xml)
  endif()
  message(STATUS "SlicerWeb: CLI module ${MY_NAME} is built as a library (lib${MY_NAME}Lib.so)")
endfunction()

function(slicerMacroBuildCLI)
  SEMMacroBuildCLI(${ARGN})
endfunction()

# A scripted CLI module is a Python program that Slicer starts: there is no library to call
function(slicerMacroBuildScriptedCLI)
  cmake_parse_arguments(MY "" "NAME" "" ${ARGN})
  message(STATUS "SlicerWeb: scripted CLI module ${MY_NAME} is not built")
endfunction()
