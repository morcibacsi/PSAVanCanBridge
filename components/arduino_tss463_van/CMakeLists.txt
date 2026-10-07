# Native ESP-IDF component. Arduino selects sources through its src/ layout.
if(IDF_VERSION VERSION_LESS "5.3")
    set(tss463_driver_components driver)
else()
    set(tss463_driver_components esp_driver_spi esp_driver_gpio)
endif()

idf_component_register(
    SRCS "src/tss46x_van.cpp" "src/tss463_spi.cpp" "src/tss463_esp_idf.cpp"
    INCLUDE_DIRS "src"
    REQUIRES ${tss463_driver_components}
    PRIV_REQUIRES esp_rom
)
target_compile_features(${COMPONENT_LIB} PUBLIC cxx_std_11)
