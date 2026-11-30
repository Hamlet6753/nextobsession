Імпорт 42479 профілів в NextObsession

1. Зроби резервну копію бази перед імпортом.
2. З кореня проекту виконай:
   .\import.ps1

   Або виконуй частини окремо:
   npx wrangler d1 execute nextobsession-db --remote --file=sql/creators_001.sql
   Вкажи фактичний шлях до SQL, якщо він лежить в іншій папці.

SQL додає лише нові записи. Існуючі та creator_ignored перевіряються без урахування регістру й початкового @. Повторний імпорт не додає дублі.
Порівняння з живою базою не виконувалося. Реальна кількість доданих може бути меншою за 42479.
JSONL має плоску структуру колонок creator. Для штатного Python-імпортера використовуй SQL з цього пакета, а не цей JSONL.

Мапінг:
Username -> username (нижній регістр, початковий @)
Creator -> name (HTML entities декодуються)
BioKeywords -> bio (абзаци зберігаються)
Location -> location
ProfileImage.Small або FullHeight з avatar.* -> avatar_url (оригінал public.onlyfans.com)
ProfileImage.Large або FullHeight з header.*, header_image.*, banner.* -> banner_url
ProfileContents.Images/Videos/Likes/Streams -> photos/videos/likes/streams
SocialLinks, webcams, wishlist -> social_links, JSON [{"url":"..."}]
Subscription.Free/Price -> subscription_type/subscription_price_cents
Age/Gender -> age/gender, без виведення з bio
updatedAt.$date -> updated_at (зберігається дата джерела)

Немає даних для website, posts, subscribers, followers, audios, media, subscription_current_price_cents, subscription_currency, pricing_checked_at: NULL.
Перший соцлінк не призначається головним website без явного значення в джерелі.
Ціна переведена у центи без вигадування валюти або актуальної акційної ціни. Free=false без ціни означає paid з невідомою ціною.
Невідомі значення статистики не підмінюються нулями. Наявні нулі зберігаються.
Категорії, етнічність, мови, огляди FindFans, службові MongoDB поля, дані власників та коди верифікації не переносяться: для них немає колонок у наданій схемі creator.
У вихідному файлі відсутня лише завершальна ]. Вона відновлена для читання, вихідний файл не змінено.
Статус джерела, якщо присутній, у нашій схемі не переноситься.

Перевірка: виконання SQL у локальному SQLite, точне збереження полів, повторний імпорт, пропуск існуючого й ігнорованого username.
Повторна конвертація:
python convert.py findfans_prod.creator.json output

Усього 42513 записів джерела; 42479 валідних унікальних профілів.
Для 6 записів без Username імʼя відновлено з URL профілю.
33 дублікати пропущено, збережено перший запис.
1 некоректний запис містить чотири usernames через кому і не імпортується.
updated_at відсутній у цьому експорті, SQL ставить час імпорту. Це не дата перевірки даних на OF.
SQL розбито на 85 частин по максимум 500 профілів.
Пакет не створює і не змінює структуру таблиць чи індексів.

Виправлений gender: регістр нормалізовано; non-binary -> nonbinary; trans/couple -> other; efmale/feale -> female.
Перевірено всі 85 частин із CHECK gender як у повідомленні з прод. Інші обмеження живої схеми не надавалися.
