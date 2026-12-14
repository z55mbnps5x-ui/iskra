# Дополнения ISKRA · 13 декабря 2026 года

Все шесть дополнений уже включены в ISKRA. Не подключайте одновременно их отдельные копии. В Lite и группах этих дополнений нет.

Версии зафиксированы по коммитам ниже. В начале каждого файла vendor добавлены ссылка и текст лицензии MIT. Даты создания репозиториев взяты из GitHub API. При проверке файлы на сайтах авторов совпадали с указанными версиями до добавления комментария. Сайты могут обновляться независимо от ISKRA.

## Озвучка и субтитры · 1.1.0

Запоминает дорожки между сериями и сезонами. Для встроенного плеера Lampa. Начните с этого плагина, если часто смотрите сериалы.

[Репозиторий](https://github.com/emoorpheus/lampa-track-remember) создан 2026-12-08. [Исходный файл 73662d04](https://github.com/emoorpheus/lampa-track-remember/blob/73662d04d017b8abca268b4cd7704ef9611c7693/track_remember.js).

Установочный URL автора

`https://emoorpheus.github.io/lampa-track-remember/track_remember.js`

## Пропуск заставок · 1.2.1

Показывает кнопку пропуска и перехода к следующей серии. Передаёт идентификаторы контента внешним базам для поиска таймкодов. Сначала попробуйте ручной режим. Не подключайте одновременно с другими плагинами пропуска.

[Репозиторий](https://github.com/emoorpheus/lampa-skip-intro) создан 2026-11-01. [Исходный файл 73cddf22](https://github.com/emoorpheus/lampa-skip-intro/blob/73cddf2257c84b3fba66f7bf4e87973cd0381384/dist/autoskip.js).

Установочный URL автора

`https://emoorpheus.github.io/lampa-skip-intro/autoskip.js`

## Адаптивные субтитры · 1.1.2

Приглушает субтитры в HDR, Dolby Vision и HLG. Нужен встроенный плеер. Результат зависит от экрана и способа вывода субтитров.

[Репозиторий](https://github.com/emoorpheus/lampa-adaptive-subtitles) создан 2026-11-01. [Исходный файл 650e9767](https://github.com/emoorpheus/lampa-adaptive-subtitles/blob/650e9767c5d732a2066ab5da8d1c9afdf6628c05/dist/adaptive_subs.js).

Установочный URL автора

`https://emoorpheus.github.io/lampa-adaptive-subtitles/adaptive_subs.js`

## Кто смотрит?

Выбор профиля при старте. Нужны Lampa 3.4.8+ и минимум два профиля CUB. При использовании можно отключить приветствие в ISKRA. Оба плагина профилей и дорожек меняют меню выбора Lampa, проверьте его на своём устройстве.

[Репозиторий](https://github.com/karpov93/lampa-who-watching) создан 2026-11-24. [Исходный файл 019104a3](https://github.com/karpov93/lampa-who-watching/blob/019104a348ca75409757ce14af12958cd10f98e5/who-watching.js).

Установочный URL автора

`https://karpov93.github.io/lampa-who-watching/who-watching.js`

## Фильтры закладок · 1.0.0

Сортировка закладок и фильтры по категориям. Не заменяет импорт из CUB. Сборщик ISKRA отключает запрос kp/ratings.json и связанные фильтры этого дополнения. Оценки в карточках по-прежнему загружает rating.js.

[Репозиторий](https://github.com/msbbol/lampa-plugins) создан 2026-11-18. [Исходный файл d99bef3e](https://github.com/msbbol/lampa-plugins/blob/d99bef3eafe453266fb6eda9455a3aeab9c8bcec/fav-sort.js).

Установочный URL автора

`https://msbbol.github.io/lampa-plugins/fav-sort.js`

## Русские названия Trakt

Нужен установленный LampaME TraktTV. Запрашивает перевод через TMDB для видимых карточек Trakt. Без TraktTV этот плагин не нужен.

[Репозиторий](https://github.com/HayimBarukh/Lampa) создан 2026-12-12. [Исходный файл 4cd0dc40](https://github.com/HayimBarukh/Lampa/blob/4cd0dc409913758501e29df9900b87d4623c8e16/plugins/trakt-russian-titles.js).

Установочный URL автора

`https://hayimbarukh.github.io/Lampa/plugins/trakt-russian-titles.js`

## CUB OFF 22 · также входит в Lite

В cuboff.js адаптированы решения двух проектов под лицензиями MIT. Уведомления об авторских правах и лицензии сохранены в самом файле.

- [Lampa Preroll Blocker · 1 ноября 2026](https://github.com/ElSanches85/lampa-preroll-blocker/tree/bf0292793dc21841aa924c7a3006b29bb31778b5) — пустой локальный каталог для XHR и fetch.
- [Lampa NoAds · 17 ноября 2026](https://github.com/myratmyradov1997/lampa-noads/tree/04c9651e63ab30d178b3731b116d45ad740310a7) — фильтрация прероллов, баннеров и VAST в событии создания плеера.

В ISKRA добавлена проверка хоста CUB и пользовательских зеркал. Плейлист и флаг continue_play сохраняются. Для сравнения изучена [реализация lampa-tv от 10 декабря](https://github.com/aawersom/lampa-tv/tree/60f6940b50ca56ba5a9d03ca2878298b69d15924). Перенаправление трафика на локальный порт из неё не применяется.
