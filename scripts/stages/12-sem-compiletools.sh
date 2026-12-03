# Native (host) GenerateCLP of SlicerExecutionModel: it writes the command line parser of a CLI module
# (<Name>CLP.h) from the module's XML description, while the module itself is compiled to wasm - of
# an extension (cmake/UseSlicerWeb.cmake) as of Slicer. It is built for the machine doing the build,
# as VTK's wrapping tools are, with the little of ITK it needs: KWSys and Expat, and the modules
# ModuleDescriptionParser asks for by name.
source /work/scripts/env.sh
HOST_ARGS=(
  -G Ninja -DCMAKE_BUILD_TYPE=Release
  -DCMAKE_C_COMPILER=gcc -DCMAKE_CXX_COMPILER=g++
  -DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache
  -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTING=OFF
)
ITK_B=$SW_BUILD/itk-compiletools
cmake -S "$SW_SRC/ITK" -B "$ITK_B" "${HOST_ARGS[@]}" \
  -DBUILD_EXAMPLES=OFF -DITK_BUILD_DEFAULT_MODULES=OFF -DITK_WRAP_PYTHON=OFF -DITK_USE_GPU=OFF \
  -DModule_ITKCommon=ON -DModule_ITKIOXML=ON -DModule_ITKExpat=ON
cmake --build "$ITK_B" -j "$SW_JOBS"

B=$SW_BUILD/sem-compiletools
cmake -S "$SW_SRC/SlicerExecutionModel" -B "$B" "${HOST_ARGS[@]}" \
  -DITK_DIR="$ITK_B" \
  -DSlicerExecutionModel_USE_JSONCPP=OFF -DSlicerExecutionModel_USE_SERIALIZER=OFF \
  -DSlicerExecutionModel_USE_UTF8=OFF -DModuleDescriptionParser_USE_PYTHON=OFF
cmake --build "$B" -j "$SW_JOBS" --target GenerateCLP
mkdir -p "$SW_INSTALL/sem-compiletools/bin"
cp "$(find "$B" -type f -name GenerateCLP -perm -u+x | head -1)" "$SW_INSTALL/sem-compiletools/bin/GenerateCLP"
# (it runs: built for this machine, not for wasm)
"$SW_INSTALL/sem-compiletools/bin/GenerateCLP" --help > /dev/null
ls -l "$SW_INSTALL/sem-compiletools/bin"
