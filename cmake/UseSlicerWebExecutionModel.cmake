# SlicerExecutionModel_USE_FILE for extensions of SlicerWeb: what a CLI module's CMakeLists.txt
# includes after find_package(SlicerExecutionModel). It is SlicerExecutionModel's own use file, but
# with SEMMacroBuildCLI of SlicerWeb, which builds a CLI module as a library the application calls
# (cmake/SlicerWebMacroBuildCLI.cmake) - the one of SlicerExecutionModel would build a program too,
# with a GenerateCLP compiled for WebAssembly.
include_directories(BEFORE ${SlicerExecutionModel_INCLUDE_DIRS})
include(${SlicerExecutionModel_CMAKE_DIR}/SEMFunctionAddExecutable.cmake)
include(${CMAKE_CURRENT_LIST_DIR}/SlicerWebMacroBuildCLI.cmake)
