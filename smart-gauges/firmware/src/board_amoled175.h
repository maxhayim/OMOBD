// Waveshare ESP32-S3-Touch-AMOLED-1.75 pin assignment.
// Source: Waveshare's example code (Apache-2.0),
//   github.com/waveshareteam/ESP32-S3-Touch-AMOLED-1.75
//   examples/arduino/libraries/Mylibrary/pin_config.h and HARDWARE_REFERENCE.md
// Not yet checked on a physical board (see docs/testing/SMART_GAUGE_VALIDATION.md).
#pragma once

#define SG_BOARD_NAME "Waveshare ESP32-S3-Touch-AMOLED-1.75"

// CO5300 AMOLED, QSPI
#define LCD_CS 12
#define LCD_SCLK 38
#define LCD_SDIO0 4
#define LCD_SDIO1 5
#define LCD_SDIO2 6
#define LCD_SDIO3 7
#define LCD_RESET 39
#define LCD_WIDTH 466
#define LCD_HEIGHT 466
// Waveshare's constructor passes column offset 6 (Arduino_CO5300 col_offset1)
#define LCD_COL_OFFSET 6

// I2C: CST9217 touch (0x5A), AXP2101 PMIC, PCF85063 RTC, QMI8658 IMU
#define IIC_SDA 15
#define IIC_SCL 14
#define TP_INT 11
#define TP_RESET 40
#define TP_ADDR 0x5A
