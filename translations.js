(function () {
  const translations = {
    'MÜŞTƏRİ KARTI': ['КАРТА КЛИЕНТА', 'CUSTOMER CARD'],
    'Personel/Admin girişi': ['Вход персонала/администратора', 'Staff/Admin login'],
    'Möhür vurmaq asandır': ['Поставить печать просто', 'Getting a stamp is easy'],
    'Bu QR kodu möhür əlavə etmək üçün kassirə göstərin.': ['Покажите этот QR-код кассиру, чтобы добавить печать.', 'Show this QR code to the cashier to add a stamp.'],
    'Bura kliklə, QR kodunu kassirə göstər': ['Нажмите здесь и покажите QR-код кассиру', 'Click here and show the QR code to the cashier'],
    'Mətn': ['Текст', 'Text'],
    'Bonus mətni': ['Текст бонуса', 'Bonus text'],
    'Qazanılacaq bonus mətni': ['Текст получаемого бонуса', 'Bonus reward text'],
    'Bonus qeydi / təsviri': ['Примечание / описание бонуса', 'Bonus note / description'],
    'Bonus banner mətni': ['Текст бонусного баннера', 'Bonus banner text'],
    'Bonus dəyəri': ['Значение бонуса', 'Bonus value'],
    'Sabit məbləğ (AZN)': ['Фиксированная сумма (AZN)', 'Fixed amount (AZN)'],
    'Məsələn, 1 kofe və ya 10%': ['Например, 1 кофе или 10%', 'For example, 1 coffee or 10%'],
    'Məsələn, 1 kofe': ['Например, 1 кофе', 'For example, 1 coffee'],
    'Məsələn, 5': ['Например, 5', 'For example, 5'],
    'Məsələn, 10': ['Например, 10', 'For example, 10'],
    'Növbəti ziyarətdə istifadə edilə bilər': ['Можно использовать при следующем посещении', 'Can be used on your next visit'],
    'Məsələn, 1 Kofe': ['Например, 1 кофе', 'For example, 1 coffee'],
    'Bonus mətnini daxil edin.': ['Введите текст бонуса.', 'Enter the bonus text.'],
    'Bonus mətnini 1-120 simvol arasında daxil edin.': ['Введите текст бонуса длиной от 1 до 120 символов.', 'Enter bonus text between 1 and 120 characters.'],
    'Maksimum 120 simvol ola bilər.': ['Максимум 120 символов.', 'Maximum 120 characters.'],
    'Bu QR kod başqa restorana aiddir. Bu restoranda xidmət almaq üçün müştəriyə məhz bu restoranın səhifəsindəki şəxsi QR kodunu açıb göstərməsini bildirin.': ['Этот QR-код относится к другому ресторану. Чтобы получить обслуживание здесь, откройте страницу именно этого ресторана и покажите его личный QR-код.', 'This QR code belongs to another restaurant. To be served here, open this restaurant’s page and show its own personal QR code.'],
    'SƏHV RESTORAN SƏHİFƏSİ': ['ОТКРЫТА СТРАНИЦА ДРУГОГО РЕСТОРАНА', 'WRONG RESTAURANT PAGE'],
    'Müştəri yanlış restoranın QR kodunu oxudub.': ['Клиент отсканировал QR-код другого ресторана.', 'The customer scanned a QR code for another restaurant.'],
    'Müştəri düzgün səhifəni açmaq üçün bu QR kodu telefonla oxusun.': ['Пусть клиент отсканирует этот QR-код телефоном, чтобы открыть нужную страницу.', 'Have the customer scan this QR code to open the correct page.'],
    'Düzgün restoran səhifəsinin QR kodu': ['QR-код страницы нужного ресторана', 'QR code for the correct restaurant page'],
    'Skanerə qayıt': ['Вернуться к сканеру', 'Return to scanner'],
    'Səhv restoran səhifəsindən ({{fromSlug}}) keçdiniz. Düzgün restoran: /{{slug}}': ['Вы перешли со страницы другого ресторана ({{fromSlug}}). Правильный ресторан: /{{slug}}', 'You came from the wrong restaurant page ({{fromSlug}}). Correct restaurant: /{{slug}}'],
    'Səhv restoran QR-ı aşkarlanmışdı. Kassirin düzgün səhifəsi açıldı: /{{slug}}': ['QR-код относился к другому ресторану. Открыта страница кассира: /{{slug}}', 'The QR code was for another restaurant. The cashier’s correct page is open: /{{slug}}'],
    'Kassir/Admin girişi': ['Вход персонала/администратора', 'Staff/Admin login'],
    'Tema seçimi': ['Выбор темы', 'Theme selection'],
    'Dil seçimi': ['Выбор языка', 'Language selection'],
    'Dil': ['Язык', 'Language'],
    'Tema rəngi': ['Цвет темы', 'Theme color'],
    'Giriş və qeydiyyat': ['Вход и регистрация', 'Sign-in and registration'],
    'Müştəri hesabı': ['Аккаунт клиента', 'Customer account'],
    'Davam etmək üçün giriş edin və ya yeni hesab yaradın.': ['Войдите или создайте аккаунт, чтобы продолжить.', 'Sign in or create an account to continue.'],
    'Restoran linki tələb olunur': ['Требуется ссылка ресторана', 'Restaurant link required'],
    'Səhifəyə daxil olmaq üçün restoranın linkində ?slug=restoran-kodu olmalıdır.': ['Для доступа используйте ссылку ресторана с параметром ?slug=код-ресторана.', 'Use the restaurant link with the ?slug=restaurant-code parameter to access this page.'],
    'Giriş': ['Вход', 'Sign in'],
    'Qeydiyyat': ['Регистрация', 'Register'],
    'Hesab adı': ['Имя аккаунта', 'Account name'],
    'Hesab adınızı daxil edin': ['Введите имя аккаунта', 'Enter your account name'],
    'Kod (4–32 simvol)': ['Код (4–32 символа)', 'Code (4–32 characters)'],
    'Kodunuzu daxil edin': ['Введите код', 'Enter your code'],
    'Kodu göstər': ['Показать код', 'Show code'],
    'Kodu gizlət': ['Скрыть код', 'Hide code'],
    'Giriş et': ['Войти', 'Sign in'],
    'Yeni hesab adı yaradın': ['Создайте имя аккаунта', 'Create an account name'],
    'Öz kodunuz (4–32 simvol)': ['Ваш код (4–32 символа)', 'Your code (4–32 characters)'],
    'Yeni kod yaradın': ['Создайте новый код', 'Create a new code'],
    'Hesab yarat': ['Создать аккаунт', 'Create account'],
    'Çıxış et': ['Выйти', 'Log out'],
    'Yüklənir...': ['Загрузка...', 'Loading...'],
    'Yüklənir': ['Загрузка', 'Loading'],
    '0 / 5 möhür': ['0 / 5 печатей', '0 / 5 stamps'],
    'Geri alınacaq əməliyyat tapılmadı.': ['Не найдена операция для отмены.', 'No operation was found to undo.'],
    'Möhür əməliyyatı bazada tamamlandı, amma kartın yenilənmiş məlumatını oxumaq alınmadı. Personel ekranını yeniləyin.': [
      'Операция с печатью сохранена, но не удалось загрузить обновлённые данные карты. Обновите панель персонала.',
      'The stamp operation was saved, but the updated card could not be loaded. Refresh the staff panel.'
    ],
    'Möhür əməliyyatı bazada tamamlandı, amma yenilənmiş müştəri kartı tapılmadı. Personel ekranını yeniləyin.': [
      'Операция с печатью сохранена, но обновлённая карта клиента не найдена. Обновите панель персонала.',
      'The stamp operation was saved, but the updated customer card was not found. Refresh the staff panel.'
    ],
    'Cari bonus': ['Текущий бонус', 'Current bonus'],
    'Bonusunuz': ['Ваш бонус', 'Your bonus'],
    'Dolu xana': ['Заполнено', 'Filled'],
    'Bonusadək qalıb': ['Осталось до бонуса', 'Stamps until bonus'],
    'Hələ möhür qazanılmış obyekt yoxdur.': ['Пока нет заведений, где вы получили печати.', 'No places with earned stamps yet.'],
    '{{count}} xana': ['{{count}} ячеек', '{{count}} stamps'],
    'Restoranın bonusu': ['Бонус ресторана', 'Restaurant bonus'],
    'Bonus səhifəsinə keç': ['Перейти к бонусной карте', 'Go to bonus page'],
    'BONUS': ['БОНУС', 'BONUS'],
    'ÜMUMİ HESABIN {{percent}} FAİZİ BONUS': ['БОНУС {{percent}}% ОТ ОБЩЕГО СЧЁТА', '{{percent}}% OF THE BILL AS BONUS'],
    '{{percent}} FAIZ BONUS': ['{{percent}}% БОНУС', '{{percent}}% BONUS'],
    '{{percent}}% bonus': ['{{percent}}% бонуса', '{{percent}}% bonus'],
    '{{amount}} AZN bonus': ['{{amount}} AZN бонуса', '{{amount}} AZN bonus'],
    '{{percent}}% bonus: {{base}} AZN + {{extra}} AZN kampaniya əlavəsi': ['Бонус {{percent}}%: {{base}} AZN + {{extra}} AZN за кампанию', '{{percent}}% bonus: {{base}} AZN + {{extra}} AZN campaign bonus'],
    'Kampaniya əlavəsi: {{amount}} AZN': ['Бонус за кампанию: {{amount}} AZN', 'Campaign bonus: {{amount}} AZN'],
    'Keçmişdən qalan: {{amount}} AZN': ['Остаток с прошлого периода: {{amount}} AZN', 'Remaining from previous balance: {{amount}} AZN'],
    'Bonuslarım': ['Мои бонусы', 'My bonuses'],
    'Məkanları kəşf et': ['Открыть заведения', 'Discover places'],
    'Hesabım': ['Мой аккаунт', 'My account'],
    'Hesabım və endirimlər': ['Мой аккаунт и скидки', 'My account and offers'],
    'Sizə özəl təkliflər': ['Персональные предложения', 'Offers for you'],
    '{{count}} yeni təklif': ['Новых предложений: {{count}}', 'New offers: {{count}}'],
    'ENDİRİMLƏR': ['СКИДКИ', 'OFFERS'],
    'Restoranlardan sizə göndərilən mesajlar burada görünəcək.': ['Сообщения от ресторанов будут отображаться здесь.', 'Messages from restaurants will appear here.'],
    '{{restaurant}} restoranında sizə özəl': ['Специально для вас в ресторане {{restaurant}}', 'A special offer for you at {{restaurant}}'],
    'Bitmə vaxtı: {{date}}': ['Срок действия до: {{date}}', 'Expires: {{date}}'],
    'Kodu dəyiş': ['Изменить код', 'Change code'],
    'Hesabı sil': ['Удалить аккаунт', 'Delete account'],
    'Hesab və şəxsi məlumatlar': ['Аккаунт и личные данные', 'Account and personal information'],
    'Hazırkı giriş kodunuzu yazın:': ['Введите текущий код доступа:', 'Enter your current access code:'],
    'Yeni giriş kodunu yazın (4–32 simvol):': ['Введите новый код доступа (4–32 символа):', 'Enter a new access code (4–32 characters):'],
    'Hesabı silmək üçün giriş kodunuzu yazın:': ['Введите код доступа, чтобы удалить аккаунт:', 'Enter your access code to delete your account:'],
    'Hesabı və şəxsi məlumatlarını silmək istədiyinizə əminsiniz?': ['Вы уверены, что хотите удалить аккаунт и личные данные?', 'Are you sure you want to delete your account and personal information?'],
    'Giriş kodu dəyişdirildi.': ['Код доступа изменён.', 'Access code changed.'],
    'Hesabınızda restoran kartı yoxdur.': ['В аккаунте нет карт заведений.', 'There are no restaurant cards in your account.'],
    'Restorana bax': ['Открыть заведение', 'View restaurant'],
    'Bonus Kart': ['Бонусная карта', 'Bonus Card'],
    'Bildirişləri deaktiv et': ['Отключить уведомления', 'Turn off notifications'],
    'Hesab məlumatları': ['Данные аккаунта', 'Account details'],
    'Ad və soyad': ['Имя и фамилия', 'Full name'],
    'Telefon': ['Телефон', 'Phone'],
    'Giriş kodunu dəyiş': ['Изменить код доступа', 'Change access code'],
    'Hazırkı kod': ['Текущий код', 'Current code'],
    'Yeni kod (4–32 simvol)': ['Новый код (4–32 символа)', 'New code (4–32 characters)'],
    'Kodu yenilə': ['Обновить код', 'Update code'],
    'Geri': ['Назад', 'Back'],
    'Bildirişlər deaktiv edildi.': ['Уведомления отключены.', 'Notifications turned off.'],
    'Supabase-də apply_customer_stamp_transaction funksiyası və ya parametr imzası tapılmadı. SQL migration-ları yoxlayın.': [
      'В Supabase не найдена функция apply_customer_stamp_transaction или её сигнатура параметров не совпадает. Проверьте SQL-миграции.',
      'The Supabase apply_customer_stamp_transaction function or its parameter signature was not found. Check the SQL migrations.'
    ],
    'Şəxsi QR kodunuz': ['Ваш личный QR-код', 'Your personal QR code'],
    'Məkan haqqında': ['О заведении', 'About the restaurant'],
    'Light': ['Светлая', 'Light'],
    'İşıqlı': ['Светлая', 'Light'],
    'Qaranlıq': ['Тёмная', 'Dark'],
    'PERSONEL VƏ ADMIN': ['ПЕРСОНАЛ И АДМИНИСТРАТОР', 'STAFF AND ADMIN'],
    'KASSİR VƏ ADMIN': ['ПЕРСОНАЛ И АДМИНИСТРАТОР', 'STAFF AND ADMIN'],
    'Dark mode': ['Тёмная тема', 'Dark mode'],
    'Light mode': ['Светлая тема', 'Light mode'],
    'Müştəri səhifəsi': ['Страница клиента', 'Customer page'],
    'Personel panelinə giriş': ['Вход в панель персонала', 'Staff panel login'],
    'Davam etmək üçün restoranın 4 rəqəmli personel PİN kodunu daxil edin.': ['Введите 4-значный PIN персонала, чтобы продолжить.', 'Enter the restaurant’s 4-digit staff PIN to continue.'],
    'Personel PİN kodu': ['PIN персонала', 'Staff PIN'],
    'Daxil ol': ['Войти', 'Log in'],
    'Panel bölmələri': ['Разделы панели', 'Panel sections'],
    'Personel skaneri': ['Сканер персонала', 'Staff scanner'],
    'Admin paneli': ['Панель администратора', 'Admin panel'],
    'Personel skaner paneli': ['Панель сканирования персонала', 'Staff scanning panel'],
    'Müştərinin QR kodunu kameraya göstərin. Kamera üçün HTTPS və ya localhost ünvanından istifadə edin.': ['Покажите QR-код клиента камере. Для камеры используйте HTTPS или адрес localhost.', 'Show the customer’s QR code to the camera. Use HTTPS or a localhost address.'],
    'Müştəri QR kodu və ya ID-si': ['QR-код или ID клиента', 'Customer QR code or ID'],
    'Müştəri ID-sini və ya QR mətnini daxil edin': ['Введите ID клиента или текст QR-кода', 'Enter the customer ID or QR code text'],
    'Müştərini tap': ['Найти клиента', 'Find customer'],
    'Kamera işləmirsə, QR kodunun mətnini və ya müştəri ID-sini daxil edin.': ['Если камера не работает, введите текст QR-кода или ID клиента.', 'If the camera is unavailable, enter the QR code text or customer ID.'],
    'Kamera üçün səhifəni HTTPS və ya localhost ünvanında açın; alternativ olaraq müştəri ID-sini daxil edin.': ['Откройте страницу по HTTPS или адресу localhost; либо введите ID клиента.', 'Open this page over HTTPS or localhost, or enter the customer ID instead.'],
    'Bu brauzerdə kamera əlçatan deyil. Müştəri ID-sini daxil edərək davam edin.': ['В этом браузере камера недоступна. Продолжите, введя ID клиента.', 'Camera access is unavailable in this browser. Continue by entering the customer ID.'],
    'Kamera icazəsi verilmədi. Brauzerin ünvan sətrindəki kamera icazəsini aktiv edin və ya müştəri ID-sini daxil edin.': ['Доступ к камере запрещён. Разрешите камеру в адресной строке браузера или введите ID клиента.', 'Camera permission was denied. Allow camera access in the browser address bar or enter the customer ID.'],
    'Bu cihazda kamera tapılmadı. Müştəri ID-sini daxil edərək davam edin.': ['На устройстве не найдена камера. Продолжите, введя ID клиента.', 'No camera was found on this device. Continue by entering the customer ID.'],
    'Kamera başqa tətbiqdə istifadə olunur və ya açıla bilmir. Digər tətbiqi bağlayın və ya müştəri ID-sini daxil edin.': ['Камера используется другим приложением или не запускается. Закройте другое приложение или введите ID клиента.', 'The camera is busy or could not start. Close other apps or enter the customer ID.'],
    'Uyğun kamera tapılmadı. Kameranı yoxlayın və ya müştəri ID-sini daxil edin.': ['Подходящая камера не найдена. Проверьте камеру или введите ID клиента.', 'No compatible camera was found. Check the camera or enter the customer ID.'],
    'Kamera başladılmadı. Yenidən cəhd edin və ya müştəri ID-sini daxil edin.': ['Камера не запустилась. Повторите попытку или введите ID клиента.', 'The camera did not start. Try again or enter the customer ID.'],
    'Kamera açıla bilmədi. Səhifəni yeniləyib yenidən cəhd edin və ya müştəri ID-sini daxil edin.': ['Не удалось открыть камеру. Обновите страницу и повторите попытку или введите ID клиента.', 'Could not open the camera. Refresh and try again, or enter the customer ID.'],
    'Daxil edilən kod düzgün deyil. Müştəri ID-sini və ya QR kodunun tam mətnini daxil edin.': ['Введён неверный код. Укажите ID клиента или полный текст QR-кода.', 'The code is invalid. Enter the customer ID or the full QR code text.'],
    'Telefon:': ['Телефон:', 'Phone:'],
    'ID:': ['ID:', 'ID:'],
    'Yeməyin məbləği (AZN)': ['Сумма заказа (AZN)', 'Bill amount (AZN)'],
    'məs: 25.00': ['например: 25.00', 'e.g. 25.00'],
    '+ Möhür əlavə et': ['+ Добавить печать', '+ Add stamp'],
    'Sonraya saxla': ['Сохранить на потом', 'Save for later'],
    'Tam xanalar dolmadan bu əməliyyat mümkün deyil.': ['Это действие доступно только после заполнения всех ячеек.', 'This action is only available after all slots are filled.'],
    'Möhür hədəfi tamamlanıb. Əvvəl bonusu istifadə edin və ya sonraya saxlayın.': ['Цель по печатям выполнена. Сначала спишите бонус или сохраните на потом.', 'Stamp goal reached. Redeem the bonus first or save it for later.'],
    'Bonusu sonraya saxlamaq istəyirsiniz?': ['Сохранить бонус на потом?', 'Save bonus for later?'],
    'Bonus sonraya saxlanıldı.': ['Бонус сохранён на потом.', 'Bonus saved for later.'],
    'Başqa müştərini skan et': ['Сканировать другого клиента', 'Scan another customer'],
    'Təhlükəli əməliyyatlar': ['Опасные операции', 'Dangerous actions'],
    '− Möhür sil': ['− Удалить печать', '− Remove stamp'],
    'Admin panelinə giriş': ['Вход в панель администратора', 'Admin panel login'],
    'Restoranın admin kodu ilə menyu, tənzimləmələr və müştəriləri idarə edin.': ['Управляйте меню, настройками и клиентами с помощью кода администратора.', 'Manage the menu, settings, and customers with the admin code.'],
    'Admin giriş kodu': ['Код администратора', 'Admin access code'],
    'Admin panelini aç': ['Открыть панель администратора', 'Open admin panel'],
    'Restoran ayarları': ['Настройки ресторана', 'Restaurant settings'],
    'Admin çıxışı': ['Выход администратора', 'Admin logout'],
    'Möhür sayı (hədəf, 1–16)': ['Количество печатей (цель, 1–16)', 'Stamp goal (1–16)'],
    'Personel PİN kodu (dəyişmək üçün yeni 4 rəqəm daxil edin)': ['PIN персонала (для изменения введите новый PIN из 4 цифр)', 'Staff PIN (enter a new 4-digit PIN to change)'],
    'Bonus rejimi': ['Режим бонуса', 'Bonus mode'],
    'Sabit məbləğ (AZN)': ['Фиксированная сумма (AZN)', 'Fixed amount (AZN)'],
    'Faiz (%)': ['Процент (%)', 'Percent (%)'],
    'Bonus məbləği (AZN)': ['Сумма бонуса (AZN)', 'Bonus amount (AZN)'],
    'Bonus faizi (%)': ['Процент бонуса (%)', 'Bonus percentage (%)'],
    'Mövcud bonus: {{amount}} AZN': ['Доступный бонус: {{amount}} AZN', 'Available bonus: {{amount}} AZN'],
    'Ümumi istifadə limiti: {{amount}} AZN': ['Общий лимит использования: {{amount}} AZN', 'Total redeemable: {{amount}} AZN'],
    'Bonus banner mətni': ['Текст баннера бонуса', 'Bonus banner text'],
    'Restoran adı': ['Название ресторана', 'Restaurant name'],
    'Restoran haqqında': ['О ресторане', 'About the restaurant'],
    'Ünvan': ['Адрес', 'Address'],
    'Əlaqə nömrəsi': ['Контактный номер', 'Contact number'],
    'Instagram': ['Instagram', 'Instagram'],
    'Rəqəmsal menyu (JSON)': ['Цифровое меню (JSON)', 'Digital menu (JSON)'],
    'Dəyişiklikləri yadda saxla': ['Сохранить изменения', 'Save changes'],
    'Müştəri siyahısı': ['Список клиентов', 'Customer list'],
    'Son 500 qeydiyyatdan keçmiş müştəri və onların cari kart balansı.': ['Последние 500 зарегистрированных клиентов и баланс их карт.', 'The 500 most recently registered customers and their current card balances.'],
    'Müştərilərdə axtar': ['Поиск клиентов', 'Search customers'],
    'Ad, hesab adı və ya telefonla axtar': ['Поиск по имени, аккаунту или телефону', 'Search by name, account, or phone'],
    'Axtarışa uyğun müştəri tapılmadı.': ['Клиенты не найдены.', 'No matching customers found.'],
    '{{shown}} / {{count}} müştəri göstərilir.': ['Показано клиентов: {{shown}} из {{count}}.', 'Showing {{shown}} of {{count}} customers.'],
    'Ad soyad': ['Имя и фамилия', 'Name'],
    'Telefon': ['Телефон', 'Phone'],
    'Möhür': ['Печати', 'Stamps'],
    'Bonus': ['Бонус', 'Bonus'],
    'Qeydiyyat': ['Регистрация', 'Registered'],
    'Möhür silmək istədiyinizdən əminsinizmi?': ['Вы уверены, что хотите удалить печать?', 'Are you sure you want to remove a stamp?'],
    'Davam etmək üçün personel PİN kodunu daxil edin.': ['Введите PIN персонала, чтобы продолжить.', 'Enter the staff PIN to continue.'],
    'Ləğv et': ['Отмена', 'Cancel'],
    'Davam et': ['Продолжить', 'Continue'],
    'Sorğu tamamlanmadı.': ['Запрос не выполнен.', 'Request did not complete.'],
    'Sorğu uğursuz oldu.': ['Не удалось выполнить запрос.', 'Request failed.'],
    'Serverlə əlaqə alınmadı.': ['Не удалось связаться с сервером.', 'Could not connect to the server.'],
    'Səhifəni birbaşa fayl kimi açmaq olmaz. Veb server üzərindən açın.': ['Нельзя открывать страницу как локальный файл. Откройте её через веб-сервер.', 'This page cannot be opened as a local file. Open it through a web server.'],
    'Təhlükəsizlik xidməti hazır deyil. Supabase mühit dəyişənlərini yoxlayın və tələb olunan SQL migration-ı tətbiq edin.': ['Служба безопасности не готова. Проверьте переменные среды Supabase и примените необходимую SQL-миграцию.', 'The security service is not ready. Check Supabase environment variables and apply the required SQL migration.'],
    'Giriş alınmadı.': ['Не удалось войти.', 'Sign-in failed.'],
    'Qeydiyyat tamamlanmadı.': ['Регистрация не завершена.', 'Registration did not complete.'],
    'Müştəri kartı yüklənmədi.': ['Не удалось загрузить карту клиента.', 'Could not load the customer card.'],
    'Müştəri kartı yenilənmədi.': ['Не удалось обновить карту клиента.', 'Could not refresh the customer card.'],
    'Müştəri kartı yenilənə bilmədi. Yenidən yoxlanılır...': ['Не удалось обновить карту клиента. Повторная попытка...', 'Could not refresh the customer card. Retrying...'],
    'Hesab adında hərf, rəqəm, boşluq, nöqtə, tire və alt xətt istifadə edin.': ['Имя аккаунта может содержать буквы, цифры и символы.', 'Account names can contain letters, numbers, and symbols.'],
    'Kod 4–32 simvoldan ibarət olmalıdır.': ['Код должен содержать 4–32 символа.', 'Code must contain 4–32 characters.'],
    'Bu hesab adı artıq istifadə olunur. Başqa hesab adı seçin.': ['Это имя аккаунта уже занято. Выберите другое.', 'That account name is already in use. Choose another.'],
    'Hesab adı və ya kod yanlışdır.': ['Неверное имя аккаунта или код.', 'Account name or code is incorrect.'],
    'Restoran tapılmadı.': ['Ресторан не найден.', 'Restaurant not found.'],
    'PİN kod yanlışdır.': ['Неверный PIN.', 'Incorrect PIN.'],
    'Personel PİN kodu yanlışdır.': ['Неверный PIN персонала.', 'Incorrect staff PIN.'],
    'Admin giriş kodu yanlışdır.': ['Неверный код администратора.', 'Incorrect admin access code.'],
    'Xüsusi giriş kodu yanlışdır.': ['Неверный специальный код доступа.', 'Incorrect admin access code.'],
    'QR kod etibarsızdır.': ['Недействительный QR-код.', 'Invalid QR code.'],
    'Müştəri QR kodu etibarsızdır.': ['Недействительный QR-код клиента.', 'Invalid customer QR code.'],
    'PİN kod 4 rəqəm olmalıdır.': ['PIN должен состоять из 4 цифр.', 'PIN must contain 4 digits.'],
    'PİN kod tam 4 rəqəmdən ibarət olmalıdır.': ['PIN должен состоять ровно из 4 цифр.', 'PIN must contain exactly 4 digits.'],
    'Düzgün hesab məbləği daxil edin.': ['Введите корректную сумму заказа.', 'Enter a valid bill amount.'],
    'Yeməyin məbləğini düzgün daxil edin.': ['Введите корректную сумму заказа.', 'Enter a valid bill amount.'],
    'Müştəri tapılmadı.': ['Клиент не найден.', 'Customer not found.'],
    'Müştəri kartı tapılmadı.': ['Карта клиента не найдена.', 'Customer card not found.'],
    'Möhür silmək üçün kartda möhür yoxdur.': ['На карте нет печатей для удаления.', 'There are no stamps to remove.'],
    'Ləğv ediləcək xal yoxdur.': ['Нет печатей для отмены.', 'There are no stamps to undo.'],
    'Aktiv bonus yoxdur.': ['Нет доступного бонуса.', 'No bonus is available.'],
    'İstifadə ediləcək bonus məbləğini düzgün daxil edin.': ['Введите корректную сумму бонуса для списания.', 'Enter a valid amount of bonus to redeem.'],
    'İstifadə ediləcək bonus məbləği düzgün deyil.': ['Некорректная сумма списания бонуса.', 'Invalid bonus redemption amount.'],
    'İstifadə ediləcək məbləğ bonus balansından çox ola bilməz.': ['Сумма списания не может превышать баланс бонуса.', 'Redemption amount cannot exceed the bonus balance.'],
    'Bonus əməliyyatı tamamlanmadı.': ['Не удалось выполнить операцию с бонусом.', 'Bonus operation could not be completed.'],
    'Möhür əməliyyatını geri almaq mümkün olmadı.': ['Не удалось отменить операцию с печатью.', 'Could not undo the stamp operation.'],
    'Sorğular çox tez-tez göndərilir. Bir az sonra yenidən cəhd edin.': ['Слишком много запросов. Попробуйте позже.', 'Too many requests. Please try again shortly.'],
    'Xidmət müvəqqəti əlçatan deyil.': ['Сервис временно недоступен.', 'Service is temporarily unavailable.'],
    'Müştəri siyahısı yüklənmədi.': ['Не удалось загрузить список клиентов.', 'Could not load the customer list.'],
    'Zəhmət olmasa xətalı sahələri düzəldin.': ['Пожалуйста, исправьте поля с ошибками.', 'Please fix the highlighted fields.'],
    'Bu restoran üçün admin giriş kodu təyin edilməyib.': ['Для этого ресторана не задан код администратора.', 'No admin access code is configured for this restaurant.'],
    'Supabase-də redeem_customer_bonus funksiyası və ya parametr imzası tapılmadı. SQL migration-ı tətbiq edin.': ['В Supabase не найдена функция redeem_customer_bonus или её сигнатура параметров не совпадает. Примените SQL-миграцию.', 'The Supabase redeem_customer_bonus function or its parameter signature was not found. Apply the SQL migration.'],
    'Server xətası (HTTP {{status}})': ['Ошибка сервера (HTTP {{status}})', 'Server error (HTTP {{status}})'],
    'QR kod kitabxanası yüklənmədi. İnternet bağlantısını yoxlayın.': ['Не удалось загрузить библиотеку QR-кодов. Проверьте подключение к интернету.', 'QR library failed to load. Check your internet connection.'],
    'QR skaner kitabxanası yüklənmədi. İnternet bağlantısını yoxlayın.': ['Не удалось загрузить библиотеку сканера QR-кодов. Проверьте подключение к интернету.', 'QR scanner library failed to load. Check your internet connection.'],
    'Müştəri kartı yoxlanılır...': ['Проверка карты клиента...', 'Checking customer card...'],
    'Müştəri kartı tapılmadı.': ['Карта клиента не найдена.', 'Customer card not found.'],
    'Kameranı başlatmaq mümkün olmadı.': ['Не удалось запустить камеру.', 'Could not start the camera.'],
    'Möhür əlavə edildi': ['Печать добавлена', 'Stamp added'],
    'Möhür silindi': ['Печать удалена', 'Stamp removed'],
    'Admin panelinə giriş alınmadı.': ['Не удалось войти в панель администратора.', 'Could not log in to the admin panel.'],
    'Dəyişikliklər yadda saxlanıldı.': ['Изменения сохранены.', 'Changes saved.'],
    'Dəyişiklikləri yadda saxlamaq alınmadı.': ['Не удалось сохранить изменения.', 'Could not save changes.'],
    'Müştəri siyahısı yüklənir...': ['Загрузка списка клиентов...', 'Loading customer list...'],
    'Hələ müştəri yoxdur.': ['Клиентов пока нет.', 'No customers yet.'],
    'Möhür əlavə edilə bilmədi.': ['Не удалось добавить печать.', 'Could not add stamp.'],
    'Bonus istifadə et': ['Списать бонус', 'Redeem bonus'],
    '{{bonus}} istifadə edildi.': ['Использован бонус: {{bonus}}.', 'Bonus used: {{bonus}}.'],
    'Bonus işlətmək üçün möhür hədəfi tamamlanmalıdır.': ['Для списания бонуса необходимо заполнить цель по печатям.', 'Complete the stamp goal before redeeming bonus.'],
    'Nə qədər manat bonus işlətmək istəyirsiniz?': ['Сколько манатов бонуса списать?', 'How much bonus would you like to redeem?'],
    'Möhür sayı': ['Количество печатей', 'Stamp count'],
    'Bonusu uğurla işlətdik.': ['Бонус успешно списан.', 'Bonus redeemed successfully.'],
    'Bonus balansı': ['Баланс бонуса', 'Bonus balance'],
    'möhür': ['печати', 'stamps'],
    'Bizdə bu qədər bonus var': ['Ваш бонусный баланс', 'Your bonus balance'],
    'Cari bonus': ['Текущий бонус', 'Current bonus'],
    'Bonusunuz': ['Ваш бонус', 'Your bonus'],
    'Keçmişdən qalan: {{amount}} AZN': ['Остаток с прошлого периода: {{amount}} AZN', 'Remaining from previous balance: {{amount}} AZN'],
    'Keçmişdən qalan bonus': ['Остаток бонуса с прошлого периода', 'Previous bonus balance'],
    '+ {{amount}} AZN keçmişdən qalan': [
      '+ {{amount}} AZN с прошлого раза',
      '+ {{amount}} AZN rollover'
    ],
    '{{amount}} AZN (+ {{carryover}} AZN keçmişdən bonus)': [
      '{{amount}} AZN (+ {{carryover}} AZN из прошлых периодов)',
      '{{amount}} AZN (+ {{carryover}} AZN carried over)'
    ],
    '{{current}} / {{goal}} möhür': ['{{current}} / {{goal}} печатей', '{{current}} / {{goal}} stamps'],
    'Müştəri ID: {{id}}': ['ID клиента: {{id}}', 'Customer ID: {{id}}'],
    'Telefon: {{phone}}': ['Телефон: {{phone}}', 'Phone: {{phone}}'],
    'ID: {{id}}': ['ID: {{id}}', 'ID: {{id}}'],
    '{{count}} müştəri göstərilir.': ['Показано клиентов: {{count}}.', 'Showing {{count}} customers.'],
    'Əlaqə': ['Контакты', 'Contact'],
    'Origin not allowed': ['Источник запроса не разрешён.', 'Request origin is not allowed.'],
    'Personel PİN kodu (dəyişmək üçün yeni 4 rəqəm daxil edin)': ['PIN персонала (для изменения введите новый PIN из 4 цифр)', 'Staff PIN (enter a new 4-digit PIN to change)'],
    'Restoran kodu: {{slug}}': ['Код ресторана: {{slug}}', 'Restaurant code: {{slug}}'],
    'Sorğu məlumatı etibarsızdır.': ['Данные запроса недействительны.', 'Invalid request data.'],
    'Möhür əməliyyatı etibarsızdır.': ['Недействительная операция с печатью.', 'Invalid stamp operation.'],
    'Personel PİN kodu 4 rəqəm olmalıdır.': ['PIN персонала должен состоять из 4 цифр.', 'Staff PIN must contain 4 digits.'],
    'Bonus dəyərini düzgün daxil edin.': ['Введите корректное значение бонуса.', 'Enter a valid bonus value.'],
    'Bonus faizi 0-100 arası olmalıdır.': ['Процент бонуса должен быть от 0 до 100.', 'Bonus percentage must be between 0 and 100.'],
    'Möhür sayı 1-16 arası tam ədəd olmalıdır.': ['Количество печатей должно быть целым числом от 1 до 16.', 'Stamp goal must be a whole number from 1 to 16.'],
    'Bonus rejimi düzgün seçilməyib.': ['Выбран неверный режим бонуса.', 'The selected bonus mode is invalid.'],
    'Menyu JSON formatında obyekt və ya siyahı olmalıdır.': ['Меню должно быть объектом или массивом JSON.', 'Menu must be a JSON object or array.'],
    'Mətn formatında daxil edin.': ['Введите текст.', 'Enter text.'],
    'Minimum {{minimum}} simvol olmalıdır.': ['Минимум {{minimum}} символа.', 'At least {{minimum}} characters are required.'],
    'Maksimum {{maximum}} simvol ola bilər.': ['Максимум {{maximum}} символов.', 'No more than {{maximum}} characters are allowed.'],
    'Boş ola bilər və ya minimum {{minimum}} simvol olmalıdır.': ['Можно оставить пустым или ввести не менее {{minimum}} символов.', 'Leave blank or enter at least {{minimum}} characters.'],
    'Restoran məlumatlarının uzunluğu etibarsızdır.': ['Недопустимая длина данных ресторана.', 'Restaurant field length is invalid.'],
    'Restoran, admin kodu və personel PİN kodu tələb olunur.': ['Требуются ресторан, код администратора и PIN персонала.', 'Restaurant, admin code, and staff PIN are required.'],
    'Restoran kodu, admin kodu və personel PİN kodu tələb olunur.': ['Требуются код ресторана, код администратора и PIN персонала.', 'Restaurant slug, admin code, and staff PIN are required.'],
    'Slug, admin kodu və cari personel PİN kodu tələb olunur.': ['Требуются slug, код администратора и текущий PIN персонала.', 'Slug, admin code, and current staff PIN are required.'],
    'Bonus məbləği çox böyükdür.': ['Сумма бонуса слишком велика.', 'Bonus amount is too large.'],
    'Hesab məbləği çox böyükdür.': ['Сумма заказа слишком велика.', 'Bill amount is too large.'],
    'Müştəri kartı hazırlana bilmədi.': ['Не удалось создать карту клиента.', 'Could not create the customer card.'],
    'Müştəri kartı yenilənmədi.': ['Не удалось обновить карту клиента.', 'Customer card could not be updated.'],
    'Restoran ayarları yenilənmədi.': ['Не удалось обновить настройки ресторана.', 'Restaurant settings could not be updated.'],
    'Çıxış məlumatını bu cihazdan silmək mümkün olmadı.': ['Не удалось удалить данные выхода с этого устройства.', 'Could not clear sign-out data from this device.'],
    'Bu cihazda müştəri məlumatını oxumaq mümkün olmadı.': ['Не удалось прочитать данные клиента на этом устройстве.', 'Could not read customer data on this device.'],
    'Müştəri məlumatı cavabda tapılmadı.': ['В ответе отсутствуют данные клиента.', 'Customer data is missing from the response.'],
    'Daimi-ni ana ekrana əlavə edin': ['Добавьте Daimi на главный экран', 'Add Daimi to your Home Screen'],
    'Safari-də Paylaş düyməsinə toxunun, sonra “Ana ekrana əlavə et” seçin. Daimi ayrıca tətbiq kimi açılacaq və bildirişləri qəbul edə biləcək.': ['В Safari нажмите «Поделиться», затем выберите «На экран Домой». Daimi будет открываться как отдельное приложение и сможет получать уведомления.', 'In Safari, tap Share, then choose “Add to Home Screen”. Daimi will open as an app and can receive notifications.'],
    'Bağla': ['Закрыть', 'Close'],
    'Daimi bildirişlərini aktiv edin': ['Включите уведомления Daimi', 'Turn on Daimi notifications'],
    'Yeni bonuslar, kampaniyalar və kart yenilikləri barədə vaxtında xəbər alın.': ['Получайте новости о бонусах, акциях и карте.', 'Get timely updates about bonuses, campaigns, and your card.'],
    'Bildirişləri aktiv et': ['Включить уведомления', 'Enable notifications'],
    'Bildirişləri aktiv etmək istəyirsiniz?': ['Хотите включить уведомления?', 'Would you like to turn on notifications?'],
    'Bonus və yeniliklər barədə vaxtında xəbər almaq üçün bildirişlərə icazə verin.': ['Разрешите уведомления, чтобы вовремя узнавать о бонусах и новостях.', 'Allow notifications to get timely updates about bonuses and news.'],
    'Bildirişləri aktiv etmək üçün Ana ekrana qısa yol yaradın (Paylaş → Ana Ekrana Əlavə Et) və yenidən sınayın.': ['Чтобы включить уведомления, добавьте сайт на главный экран (Поделиться → На экран Домой) и попробуйте снова.', 'To enable notifications, add a Home Screen shortcut (Share → Add to Home Screen) and try again.'],
    'Brauzer icazə sorğusunu avtomatik blokladı. “Bildirişləri aktiv et” düyməsinə toxunaraq yenidən sınayın.': ['Браузер заблокировал автоматический запрос. Нажмите «Включить уведомления» и попробуйте снова.', 'The browser blocked the automatic permission request. Tap “Enable notifications” and try again.'],
    'Bu brauzer push bildirişlərini dəstəkləmir. Saytı dəstəklənən brauzerdə və HTTPS bağlantısı ilə açın.': ['Этот браузер не поддерживает push-уведомления. Откройте сайт в поддерживаемом браузере через HTTPS.', 'This browser does not support push notifications. Open the site in a supported browser over HTTPS.'],
    'İndi yox': ['Не сейчас', 'Not now'],
    'Bildirişlər aktivləşdirilir…': ['Включаем уведомления…', 'Enabling notifications…'],
    'Bildiriş icazəsi verilmədi. İcazəni brauzer ayarlarından dəyişə bilərsiniz.': ['Разрешение на уведомления не выдано. Его можно изменить в настройках браузера.', 'Notification permission was not granted. You can change it in browser settings.'],
    'Bildirişlər aktivdir.': ['Уведомления включены.', 'Notifications are enabled.'],
    'Bildiriş xidməti qurulmayıb. Sayt administratoruna müraciət edin.': ['Сервис уведомлений не настроен. Обратитесь к администратору сайта.', 'Notification service is not configured. Contact the site administrator.'],
    'Bildiriş abunəliyi üçün restoran linki tələb olunur.': ['Для подписки на уведомления нужна ссылка ресторана.', 'A restaurant link is required to subscribe to notifications.'],
    'Bildirişləri aktivləşdirmək alınmadı. Yenidən cəhd edin.': ['Не удалось включить уведомления. Попробуйте ещё раз.', 'Could not enable notifications. Please try again.'],
    'Bildiriş başlığı': ['Заголовок уведомления', 'Notification title'],
    'Mesaj': ['Сообщение', 'Message'],
    'Məsələn, Yeni bonus fürsəti': ['Например, Новая бонусная возможность', 'For example, A new bonus offer'],
    'Müştərilərinizə göndəriləcək mesajı yazın.': ['Введите сообщение для ваших клиентов.', 'Write the message you want to send to your customers.'],
    'Admin kodu tələb olunur.': ['Требуется код администратора.', 'Admin code is required.'],
    'Bildirişləri aktivləşdirmək üçün əvvəl hesabınıza daxil olun.': ['Сначала войдите в аккаунт, чтобы включить уведомления.', 'Sign in to your account before enabling notifications.'],
    'Seçilmiş: {{count}} müştəri': ['Выбрано клиентов: {{count}}', 'Selected customers: {{count}}'],
    'Seçilmiş müştərilərə kampaniya mesajı': ['Кампания для выбранных клиентов', 'Campaign message to selected customers'],
    'Təklifi, mətni və etibarlılıq müddətini seçilmiş müştərilərə birbaşa göndərin.': ['Отправьте выбранным клиентам предложение, текст и срок действия.', 'Send the offer, message, and validity period directly to selected customers.'],
    'Müştəri üçün təklif': ['Предложение для клиента', 'Customer offer'],
    'Müştəri kartının dizaynı': ['Дизайн карты клиента', 'Customer card design'],
    'Kartın rəng və möhür görünüşü müştəri səhifəsində tətbiq olunacaq.': ['Цвета и печати карты появятся на странице клиента.', 'The card colors and stamps will appear on the customer page.'],
    'Zəfəran': ['Шафран', 'Saffron'],
    'Gecə': ['Ночь', 'Midnight'],
    'Sitrus': ['Цитрус', 'Citrus'],
    'Terrakota': ['Терракота', 'Terracotta'],
    'Meşə': ['Лес', 'Forest'],
    'Okean': ['Океан', 'Ocean'],
    'Gül bağı': ['Розовый сад', 'Rose garden'],
    'Bənövşə': ['Фиалка', 'Violet'],
    'Müştəri ilə əlaqə': ['Связь с клиентами', 'Customer outreach'],
    'Müştərilər və mesajlar': ['Клиенты и сообщения', 'Customers and messages'],
    'Son 500 qeydiyyatlı müştəri arasından seçin, sonra onlara təklif və mesaj göndərin.': ['Выберите клиентов из последних 500 зарегистрированных, затем отправьте им предложение и сообщение.', 'Choose from the 500 most recently registered customers, then send them an offer and message.'],
    'Müştəriləri tapın və seçin': ['Найдите и выберите клиентов', 'Find and select customers'],
    'Adla axtarın, filtrlərdən istifadə edin və mesaj alacaq müştəriləri seçin.': ['Ищите по имени, используйте фильтры и выберите клиентов для сообщения.', 'Search by name, use filters, and select who should receive the message.'],
    'ADDIM 2 · TƏKLİF GÖNDƏR': ['ШАГ 2 · ОТПРАВИТЬ ПРЕДЛОЖЕНИЕ', 'STEP 2 · SEND AN OFFER'],
    'Seçilmiş müştərilərə mesaj göndərin': ['Отправьте сообщение выбранным клиентам', 'Send a message to selected customers'],
    'Təklifi və müddəti seçin, mesajınızı yazıb göndərin.': ['Выберите предложение и срок, напишите сообщение и отправьте его.', 'Choose an offer and duration, write your message, then send it.'],
    'Seçilmiş: {{count}} · Bildiriş aktiv: {{subscribed}}': ['Выбрано: {{count}} · Уведомления активны: {{subscribed}}', 'Selected: {{count}} · Notifications active: {{subscribed}}'],
    '{{count}} aktiv bildiriş': ['Активные уведомления: {{count}}', '{{count}} active notifications'],
    'DAİMİ': ['DAİMİ', 'DAIMI'],
    'SADİQLİK KARTI': ['КАРТА ЛОЯЛЬНОСТИ', 'LOYALTY CARD'],
    'ZƏFƏRAN': ['ШАФРАН', 'SAFFRON'],
    'GECƏ İŞIQLARI': ['НОЧНЫЕ ОГНИ', 'NIGHT LIGHTS'],
    'SİTRUS BAĞI': ['ЦИТРУСОВЫЙ САД', 'CITRUS GARDEN'],
    'TERRAKOTA': ['ТЕРРАКОТА', 'TERRACOTTA'],
    'MEŞƏ YOLU': ['ЛЕСНАЯ ТРОПА', 'FOREST PATH'],
    'Kampaniya müddəti 1–720 saat aralığında olmalıdır.': ['Срок кампании должен быть от 1 до 720 часов.', 'Campaign duration must be between 1 and 720 hours.'],
    'Təklifin adını yazın.': ['Введите название предложения.', 'Enter an offer title.'],
    'Müştərilərə göndəriləcək mesajı yazın.': ['Введите сообщение для клиентов.', 'Write the message for customers.'],
    'Mesajı qısaldın; müddət daxil olmaqla maksimum 500 simvol göndərilə bilər.': ['Сократите сообщение: максимум 500 символов вместе со сроком.', 'Shorten the message; it can be up to 500 characters including duration.'],
    'Mesaj göndərildi': ['Сообщение отправлено', 'Message sent'],
    'Mesaj qismən çatdırıldı': ['Сообщение доставлено частично', 'Message partially delivered'],
    'Kampaniya yaradıldı': ['Кампания создана', 'Campaign created'],
    'Seçilmiş müştərilərin aktiv bildiriş abunəsi yoxdur.': ['У выбранных клиентов нет активной подписки на уведомления.', 'Selected customers have no active notification subscription.'],
    'Mesaj çatdırıldı: {{sent}} / {{total}} cihaz. Təklif {{hours}} saat aktivdir. Kod: {{code}}.': ['Сообщение доставлено: {{sent}} / {{total}} устройств. Предложение действует {{hours}} ч. Код: {{code}}.', 'Message delivered: {{sent}} / {{total}} devices. Offer is valid for {{hours}} hours. Code: {{code}}.'],
    'Bəzi əlavə kampaniya detalları yadda saxlanmadı.': ['Некоторые дополнительные данные кампании не сохранены.', 'Some additional campaign details were not saved.'],
    'Mesaj göndərilmədi': ['Сообщение не отправлено', 'Message not sent'],
    'Kampaniyalar': ['Кампании', 'Campaigns'],
    'Göndərilən kampaniyalar və onların kodları': ['Отправленные кампании и их коды', 'Sent campaigns and their codes'],
    'Hələ kampaniya göndərilməyib.': ['Кампании ещё не отправлялись.', 'No campaigns have been sent yet.'],
    'Kampaniya': ['Кампания', 'Campaign'],
    'Kampaniya bitib': ['Кампания завершена', 'Campaign ended'],
    'Aktivdir': ['Активна', 'Active'],
    'Müddət məlum deyil': ['Срок неизвестен', 'Duration unknown'],
    'Kampaniya kodu': ['Код кампании', 'Campaign code'],
    '{{count}} müştəri': ['Клиентов: {{count}}', '{{count}} customers'],
    'Bitmə vaxtı: {{date}}': ['Время окончания: {{date}}', 'Ended: {{date}}'],
    'Müddət bitir: {{date}}': ['Срок истекает: {{date}}', 'Expires: {{date}}'],
    'Kampaniyalar yüklənir...': ['Загрузка кампаний...', 'Loading campaigns...'],
    'Kampaniyaları yükləmək alınmadı.': ['Не удалось загрузить кампании.', 'Could not load campaigns.'],
    'Sil': ['Удалить', 'Delete'],
    'Kampaniyanı sil': ['Удалить кампанию', 'Delete campaign'],
    'Bu kampaniyanı silmək istəyirsiniz?': ['Удалить эту кампанию?', 'Delete this campaign?'],
    'Kampaniyanı silmək alınmadı.': ['Не удалось удалить кампанию.', 'Could not delete campaign.'],
    'Kampaniya yaradıldı, amma seçilmiş müştərilərin aktiv bildiriş abunəsi yoxdur.': ['Кампания создана, но выбранные клиенты не подписаны на уведомления.', 'Campaign created, but selected customers have no active notification subscription.'],
    'Mesaj çatdırıldı: {{sent}} / {{total}} cihaz. Təklif {{hours}} saat aktivdir.': ['Сообщение доставлено: {{sent}} / {{total}} устройств. Предложение действует {{hours}} ч.', 'Message delivered: {{sent}} / {{total}} devices. Offer is valid for {{hours}} hours.'],
    'Çatdırılmadı: {{count}}': ['Не доставлено: {{count}}', 'Not delivered: {{count}}'],
    'Kampaniya qeydə alındı, ancaq mesaj göndərilmədi: ': ['Кампания записана, но сообщение не отправлено: ', 'Campaign was recorded, but the message could not be sent: '],
    'Bildiriş statusu': ['Статус уведомлений', 'Notification status'],
    'Görünənlərin hamısını seç': ['Выбрать всех видимых', 'Select all visible'],
    'Seçimi təmizlə': ['Снять выбор', 'Clear selection'],
    'Ad, telefon və ya ID ilə axtar': ['Поиск по имени, телефону или ID', 'Search by name, phone, or ID'],
    'Möhür sayı (min–max)': ['Количество печатей (мин.–макс.)', 'Stamp count (min–max)'],
    'Minimum möhür': ['Минимум печатей', 'Minimum stamps'],
    'Maksimum möhür': ['Максимум печатей', 'Maximum stamps'],
    'Son ziyarət / aktivlik': ['Последний визит / активность', 'Last visit / activity'],
    'Bütün müştərilər': ['Все клиенты', 'All customers'],
    'Son 30 gündə aktiv': ['Активны за последние 30 дней', 'Active in the last 30 days'],
    'Son 90 gündə aktiv': ['Активны за последние 90 дней', 'Active in the last 90 days'],
    '90 gündür aktiv deyil': ['Неактивны 90 дней', 'Inactive for 90 days'],
    'Heç ziyarət etməyib': ['Ещё не посещали', 'Never visited'],
    'PERSONEL VƏ ADMİN': ['ПЕРСОНАЛ И АДМИНИСТРАТОР', 'STAFF & ADMIN'],
    'Ümumi ödənilmiş məbləğ': ['Общая сумма покупок', 'Total amount paid'],
    'Aktivdir': ['Активна', 'Active'],
    'Abunə deyil': ['Не подписан', 'Not subscribed'],
    'Ad və soyad': ['Имя и фамилия', 'First and last name'],
    'Ümumi ödənilmiş məbləğ: {{amount}} AZN': ['Общая сумма покупок: {{amount}} AZN', 'Total amount paid: {{amount}} AZN']
  };

  const languageNames = ['az', 'ru', 'en'];
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();
  let language = 'az';

  function getLanguage() {
    return language;
  }

  function translate(value, replacements) {
    const text = String(value == null ? '' : value);
    let output = text;
    if (language !== 'az') {
      const languageIndex = language === 'ru' ? 0 : 1;
      const direct = translations[text];
      if (direct) {
        output = direct[languageIndex];
      } else {
        for (const [source, localized] of Object.entries(translations)) {
          const knownVersion = localized.find(candidate => text === candidate);
          if (knownVersion) {
            output = localized[languageIndex];
            break;
          }
          if (text.startsWith(source)) {
            output = localized[languageIndex] + text.slice(source.length);
            break;
          }
        }
        if (output === text) {
          const percentBonus = text.match(/^(\d+(?:[.,]\d+)?)%\s*bonus$/i);
          const faizBonus = text.match(/^(\d+(?:[.,]\d+)?)\s+FA[Iİ]Z\s+BONUS$/i);
          const billBonus = text.match(/^ÜMUMİ HESABIN\s+(\d+(?:[.,]\d+)?)\s+FAİZİ\s+BONUS$/i);
          const localizedPercentBonus = text.match(/^(\d+(?:[.,]\d+)?)%\s*(?:bonus|бонус(?:а)?)$/i);
          const localizedStampCount = text.match(/^(\d+)\s+(?:stamps|ячеек)$/i);
          const localizedFixedBonus = text.match(/^(\d+(?:[.,]\d+)?)\s+AZN\s+(?:bonus|бонуса)$/i);
          if (percentBonus || localizedPercentBonus) output = translations['{{percent}}% bonus'][languageIndex].replace('{{percent}}', (percentBonus || localizedPercentBonus)[1]);
          else if (faizBonus) output = translations['{{percent}} FAIZ BONUS'][languageIndex].replace('{{percent}}', faizBonus[1]);
          else if (billBonus) output = translations['ÜMUMİ HESABIN {{percent}} FAİZİ BONUS'][languageIndex].replace('{{percent}}', billBonus[1]);
          else if (localizedStampCount) output = translations['{{count}} xana'][languageIndex].replace('{{count}}', localizedStampCount[1]);
          else if (localizedFixedBonus) output = translations['{{amount}} AZN bonus'][languageIndex].replace('{{amount}}', localizedFixedBonus[1]);
        }
      }
    }
    if (replacements) {
      Object.entries(replacements).forEach(([key, replacement]) => {
        output = output.split(`{{${key}}}`).join(String(replacement));
      });
    }
    return output;
  }

  function applyLanguage(nextLanguage) {
    language = languageNames.includes(nextLanguage) ? nextLanguage : 'az';
    document.documentElement.lang = language;
    const cashierPage = /(?:^|\/)kassir\.html$/i.test(window.location.pathname);
    document.title = cashierPage
      ? ['Daimi — Personel və Admin', 'Daimi — Персонал и администратор', 'Daimi — Staff & Admin'][languageNames.indexOf(language)]
      : ['Daimi — Rəqəmsal Sadiqlik Kartı', 'Daimi — Карта лояльности', 'Daimi — Digital Loyalty Card'][languageNames.indexOf(language)];

    const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (textWalker.nextNode()) {
      const node = textWalker.currentNode;
      if (!originalText.has(node)) originalText.set(node, node.nodeValue);
      const source = originalText.get(node);
      const trimmed = source.trim();
      if (!trimmed) continue;
      const translated = translate(trimmed);
      if (translated !== trimmed) {
        const leading = source.match(/^\s*/)[0];
        const trailing = source.match(/\s*$/)[0];
        node.nodeValue = `${leading}${translated}${trailing}`;
      } else {
        node.nodeValue = source;
      }
    }

    document.querySelectorAll('[placeholder], [title], [aria-label]').forEach(element => {
      ['placeholder', 'title', 'aria-label'].forEach(attribute => {
        if (!element.hasAttribute(attribute)) return;
        let originals = originalAttributes.get(element);
        if (!originals) {
          originals = {};
          originalAttributes.set(element, originals);
        }
        if (originals[attribute] === undefined) originals[attribute] = element.getAttribute(attribute);
        element.setAttribute(attribute, translate(originals[attribute]));
      });
    });

    document.querySelectorAll('[data-language]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.language === language));
      button.classList.toggle('active', button.dataset.language === language);
    });
    try {
      localStorage.setItem('daimi_language', language);
    } catch (error) {
      console.warn('Dil seçimi yadda saxlanmadı:', error);
    }
    window.dispatchEvent(new CustomEvent('daimi-language-change', { detail: { language } }));
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-language]');
    if (button) applyLanguage(button.dataset.language);
  });

  let storedLanguage = 'az';
  try {
    const stored = localStorage.getItem('daimi_language');
    if (languageNames.includes(stored)) storedLanguage = stored;
  } catch (error) {
    console.warn('Yadda saxlanmış dil seçimi oxunmadı:', error);
  }
  applyLanguage(storedLanguage);

  window.DaimiI18n = {
    getLanguage,
    t: translate,
    setLanguage: applyLanguage,
    bonusText: (value, fallback = '') => {
      const localized = window.DaimiBonusText?.parse(value);
      if (!localized) return fallback;
      if (localized[language]) return localized[language];
      const source = localized.az || localized.en || localized.ru || fallback;
      return translate(source);
    }
  };
})();
