cmake_minimum_required(VERSION 3.16)

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
# Keep the component manager lock per environment: a shared root lock records
# the target chip, and rewriting it on every switch forces a full reconfigure.
idf_build_set_property(DEPENDENCIES_LOCK "${CMAKE_BINARY_DIR}/dependencies.lock")
# Fix-ups after IDF's mbedTLS config, for every component (see the header).
idf_build_set_property(COMPILE_DEFINITIONS
    "MBEDTLS_USER_CONFIG_FILE=\"${CMAKE_CURRENT_LIST_DIR}/config/mbedtls_user_config.h\"" APPEND)
project(ulp_lp_core_van_tx)
