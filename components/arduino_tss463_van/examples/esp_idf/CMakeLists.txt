cmake_minimum_required(VERSION 3.16)
# Use the library checkout as an extra component without copying its sources.
set(EXTRA_COMPONENT_DIRS "${CMAKE_CURRENT_LIST_DIR}/../..")
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(tss463_van_receive)
