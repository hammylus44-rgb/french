# Распознавание речи в телефоне

Звук обрабатывается на устройстве и никуда не отправляется.

| Файлы | Источник | Лицензия |
|---|---|---|
| `engine.*`, `sherpa-onnx-asr.js` | [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.12.20, сборка для браузера; из `engine.js` убран загрузчик английской модели | Apache 2.0 |
| `ru/` | [vosk-model-small-streaming-ru](https://huggingface.co/alphacep/vosk-model-small-streaming-ru), Alpha Cephei, сборка `sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16`, без изменений | Apache 2.0 |
| `fr/` | [Kroko-ASR](https://huggingface.co/Banafo/Kroko-ASR), Banafo, сборка `sherpa-onnx-streaming-zipformer-fr-kroko-2025-08-06`, без изменений | [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) |
