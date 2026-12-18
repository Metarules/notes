Поиск QR в кадре камеры и на фото чека (scan.js): ZXing — заметно лучше jsQR находит мелкий и плотный QR фискального чека.

- reader.js, zxing_reader.wasm — zxing-wasm 3.1.9 (MIT), https://github.com/Sec-ant/zxing-wasm — сборка только для чтения кодов (ZXing-C++, Apache License 2.0).

Загружаются при первом открытии сканера. Не загрузился — QR ищет запасной jsQR (js/vendor/jsqr.js).
