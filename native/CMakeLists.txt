cmake_minimum_required(VERSION 3.21)
project(gd_ane_bot LANGUAGES C CXX)

if(NOT CMAKE_SYSTEM_NAME STREQUAL "Darwin" OR NOT CMAKE_SYSTEM_PROCESSOR MATCHES "^(arm64|aarch64)$")
  message(FATAL_ERROR "ANE neural bots require Apple Silicon macOS (arm64)")
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED YES)

set(GD_BACKEND "ANE" CACHE STRING "Inference backend: ANE, ACCELERATE, SIMD")
set_property(CACHE GD_BACKEND PROPERTY STRINGS ANE ACCELERATE SIMD)

include(FetchContent)
set(ANE_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(ANE_BUILD_DIAGNOSTICS OFF CACHE BOOL "" FORCE)
set(ANE_BUILD_BENCHMARKS OFF CACHE BOOL "" FORCE)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)

FetchContent_Declare(
  ane_native
  GIT_REPOSITORY https://github.com/paoloanzn/ane-native.git
  GIT_TAG v0.2.0
)
FetchContent_MakeAvailable(ane_native)

function(gd_configure_target tgt)
  target_compile_definitions(${tgt} PRIVATE ACCELERATE_NEW_LAPACK)
  if(GD_BACKEND STREQUAL "ACCELERATE")
    target_compile_definitions(${tgt} PRIVATE GD_BACKEND_ACCELERATE)
  elseif(GD_BACKEND STREQUAL "SIMD")
    target_compile_definitions(${tgt} PRIVATE GD_BACKEND_SIMD)
  else()
    target_compile_definitions(${tgt} PRIVATE GD_BACKEND_ANE)
  endif()
  target_compile_options(${tgt} PRIVATE -O3 -Wall -Wextra)
  target_link_libraries(${tgt} PRIVATE
    ane::ane_native
    "-framework Accelerate"
    "-framework Foundation"
    "-framework CoreFoundation"
    "-framework IOSurface"
    objc
  )
endfunction()

add_executable(ane_bot_worker ane_bot_worker.cpp)
gd_configure_target(ane_bot_worker)

add_executable(ane_benchmark_harness ane_benchmark_harness.cpp)
gd_configure_target(ane_benchmark_harness)

add_executable(ane_trainer_cpp ane_trainer_cpp.cpp)
gd_configure_target(ane_trainer_cpp)

add_executable(vision_trainer vision_trainer.cpp)
gd_configure_target(vision_trainer)

option(GD_BUILD_TRACK_BUILDER "Build opt-in ANE AI Track Builder trainer and worker" OFF)
if(GD_BUILD_TRACK_BUILDER)
  add_executable(track_builder_trainer track_builder_trainer.cpp)
  gd_configure_target(track_builder_trainer)

  add_executable(ane_track_builder_worker ane_track_builder_worker.cpp)
  gd_configure_target(ane_track_builder_worker)
endif()
