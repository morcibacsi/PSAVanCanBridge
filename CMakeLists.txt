cmake_minimum_required(VERSION 3.16)

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
# Keep the component manager lock per environment: a shared root lock records
# the target chip, and rewriting it on every switch forces a full reconfigure.
idf_build_set_property(DEPENDENCIES_LOCK "${CMAKE_BINARY_DIR}/dependencies.lock")
project(ulp_lp_core_van_tx)
