# Инструкции проекта

- APK подписывать только ключом `android/debug-prototype.keystore` (алиас и пароль `prototype`). Он лежит в репозитории и прописан в `android/app/build.gradle` для debug и release. Новый ключ не создавать, чтобы обновления ставились поверх установленной версии.
- После каждой правки: запушить в `main`, дождаться сборки в GitHub Actions, скачать APK в `/storage/emulated/0/Download/`.
