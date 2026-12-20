# Проверка ISKRA

Нужны Node.js 24 и системные библиотеки Chromium. Из корня ISKRA выполните

```bash
npm ci
npx playwright install chromium --only-shell
npm run build
npm test
```

Стенд запускает 12 отдельных файлов, пять групп и единую сборку Lite. Проверяется загрузка в прямом порядке после готовности приложения и в обратном до события ready. В каждом случае файлы подключаются повторно. Стенд использует jQuery и упрощённые объекты Lampa. Среди проверок есть сбои сети, запоздалые ответы, повторное подключение, переключение модулей, импорт закладок и очистка кэша с искусственной задержкой.

## Интеграционный тест

Соберите в отдельной временной папке [исходники Lampa 3.5.3](https://github.com/yumata/lampa-source/tree/a252b3c384ecd33c8bd8424e4cc79e84bff3fb7c). Пример для Bash

```bash
export LAMPA_CORE="$(mktemp -d)/core"
git clone https://github.com/yumata/lampa-source.git "$LAMPA_CORE"
(
  set -e
  cd "$LAMPA_CORE"
  git checkout --detach a252b3c384ecd33c8bd8424e4cc79e84bff3fb7c
  npm install --ignore-scripts --no-audit --no-fund --legacy-peer-deps
  printf '\nexports.lmx_test = merge;\n' >> gulpfile.js
  ./node_modules/.bin/gulp lmx_test
)
node tests/core.cjs
LMX_PATH=dist/iskra.js node tests/core.cjs
```

Playwright загружает приложение из public/ и dest/app.js, а подключаемый плагин из dist. Внешние запросы перехватываются. История, расписание, закладки, описания и постеры тестовые. Сценарий проверяет пульт через клавиатуру, карточку, возврат, прогресс фильма и серии, подборку, календарь, выбор акцента и перезапуск. В ISKRA проверяются запуск и отключение шести дополнений, сортировка закладок и перевод карточки Trakt.

Браузер кодирует локальный ролик WebM 1280×720. Встроенный плеер Lampa должен воспроизвести его, показать HD и снять метку при выходе. После перезапуска проверяется фактический запрос фона w780. Снимки экрана находятся в /tmp/lmx-home.png и /tmp/lmx-full.png. Запускайте два сценария последовательно.

Этот стенд не измеряет производительность телевизора, доступность внешних сервисов, реальную синхронизацию профилей, аппаратный HDR и вывод многоканального звука.

## Регрессия пустой главной TMDB

Для проверки запустите в том же окружении оба сценария без закладок и истории.

```bash
LMX_SCENARIO=regional LMX_PATH=dist/iskra.js node tests/core.cjs
LMX_SCENARIO=offline LMX_PATH=dist/iskra.js node tests/core.cjs
```

Первый сценарий имитирует доступ через региональный прокси Lampa при недоступном прямом соединении. Во втором все запросы к каталогу завершаются ошибкой. Проверяется, что заголовок баннера не занимает место и кнопка повторной загрузки доступна на экране.

## Главная 4K

```bash
node scripts/build.cjs --publish-files
LMX_SCENARIO=picks LMX_PATH=docs/iskra.js node tests/core.cjs
ISKRA_MENU=1 LMX_SCENARIO=picks LMX_PATH=docs/iskra.js node tests/core.cjs
```

Проверяются три ряда, типы карточек, позиция в чарте или дата премьеры, пороги TMDB 7 и 2 000 голосов IMDb и отметка 4K, отсутствие дублей между рядами, смена карточек кнопкой в заголовке и с пульта, фокус, вход в сериал, подбор по настроению и времени, статистика, единая вкладка ISKRA, выбор акцента, исключения и антиспойлер. Снимок сохраняется в /tmp/lmx-picks.png. Переменная LIVE_ART=1 разрешает реальные запросы изображений к images.justwatch.com. Остальные сценарии используют прежнюю главную с выключенной опцией 4K.

Для проверки логотипов, описания и видимости кнопок используйте `LMX_SCENARIO=layout TV_HEIGHT=720 LMX_PATH=docs/iskra.js node tests/core.cjs`. Повторите с высотой 1080 и 2160.

## Сообщения об ошибках

Выполните `node tests/friendly-errors.cjs` для проверки фильтра, сохранения обычных сообщений и кнопок. Для проверки с Lampa выполните `LMX_SCENARIO=errors LMX_PATH=docs/iskra.js node tests/core.cjs`.
