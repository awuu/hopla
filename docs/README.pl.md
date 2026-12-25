<div align="center">

<a href="../README.md">English</a> · <b>Polski</b>

<img src="img/banner.png" alt="Hopla: upuść plik, zeskanuj kod, masz go w telefonie">

### Przerzucaj pliki między komputerem a telefonem. Na Windowsa.

**U góry ekranu siedzi mała szklana pigułka. Upuść na nią plik, zeskanuj kod QR i pobierz plik w przeglądarce telefonu.**
Działa też w drugą stronę. Bez konta, bez chmury i bez instalowania czegokolwiek na telefonie.

<a href="#instalacja">Instalacja</a> · <a href="#na-telefon">Na telefon</a> · <a href="#na-komputer">Na komputer</a> · <a href="#telefon-się-nie-łączy">Telefon się nie łączy?</a> · <a href="#bezpieczeństwo">Bezpieczeństwo</a>

<img src="img/hop.gif" width="560" alt="Plik upuszczony na pigułkę odbija się od trampoliny i ląduje w telefonie, potem pojawia się kod QR">

</div>

## Na telefon

<table><tr>
<td width="50%" align="center" valign="top"><img src="img/code.png" alt="Kod QR w otwartym panelu"><br><b>Upuść i zeskanuj</b><br><sub>Przeciągnij pliki na pigułkę i skieruj aparat na kod. Link działa 10 minut.</sub></td>
<td width="50%" align="center" valign="top"><img src="img/phone-files.png" alt="Lista plików w telefonie"><br><b>Pobierz</b><br><sub>Wybierz pliki. Kolejne upuszczone na pigułkę pojawią się tu same.</sub></td>
</tr></table>

## Na komputer

<table><tr>
<td width="50%" align="center" valign="top"><img src="img/phone-sent.png" alt="Pliki wysłane z telefonu"><br><b>Wyślij na komputer</b><br><sub>Ta sama strona wysyła zdjęcia, filmy i inne pliki. Widać postęp, można anulować i ponowić.</sub></td>
<td width="50%" align="center" valign="top"><img src="img/connected.png" alt="Pliki odebrane na komputerze"><br><b>Prosto do folderu</b><br><sub>Pliki trafiają do <code>Pobrane\Hopla</code>. Istniejący plik nigdy nie jest nadpisywany.</sub></td>
</tr></table>

Nie masz nic do wysłania? Kliknij pigułkę i wybierz **Odbierz z telefonu**. W tym samym miejscu zmienisz folder na pliki z telefonu.

<kbd>Win</kbd> + <kbd>J</kbd> pokazuje i chowa pigułkę, gdy Hopla działa w tle. Hopla mówi po polsku, angielsku, chińsku i rosyjsku.

## Instalacja

1. Pobierz **[Hopla-Setup.exe](https://github.com/awuu/hopla/releases/latest)** i uruchom.
2. Wybierz język i zdecyduj, czy Hopla ma działać w tle, czy tylko wtedy, gdy ją otworzysz z menu Start.
3. Upuść plik na pigułkę. Za pierwszym razem zapora Windows zapyta o zgodę. Wybierz **Zezwalaj** i zaznacz też sieci publiczne, jeśli tak oznaczone jest Twoje domowe Wi-Fi.

Wersja **Hopla-Portable.exe** działa bez instalowania.

Pliki nie mają płatnego certyfikatu wydawcy, więc SmartScreen może pokazać ostrzeżenie. Jeśli ufasz źródłu, wybierz **Więcej informacji → Uruchom mimo to**. Pliki buduje GitHub z kodu w tym repozytorium.

## Telefon się nie łączy?

- Połącz oba urządzenia z **tym samym Wi-Fi** i wyłącz VPN w telefonie.
- Kliknij **Odblokuj w zaporze** i zgódź się w oknie Windows. Zapora zostaje włączona: przepuszcza tylko Hoplę, tylko z Twojej sieci. Windows pyta raz, a wyjątek zostaje. Usuniesz go, klikając prawym przyciskiem ikonę przy zegarze i odznaczając **Przepuszczaj Hoplę przez zaporę**. Zrób to też przed odinstalowaniem.
- Masz antywirus z własną zaporą, np. ESET? Oznacz w nim swoje Wi-Fi jako zaufane.
- **Sieci dla gości, hotelowe i firmowe** często blokują takie połączenia. Pomaga hotspot z telefonu.
- W panelu możesz ręcznie zmienić adres komputera.

## Bezpieczeństwo

**W sieci lokalnej ruch idzie zwykłym HTTP, bez szyfrowania.** Ktoś w tym samym Wi-Fi, kto potrafi podsłuchać ruch, mógłby odczytać pliki. Używaj Hopli w sieci, której ufasz.

- Każdy link ma losowy, 192-bitowy token. Zły lub wygasły zwraca 404.
- Serwer działa tylko wtedy, gdy jest aktywny link.
- Telefon widzi nazwy i rozmiary, nigdy ścieżki z dysku.
- Hopla nie ma konta, śledzenia ani własnego serwera w internecie.

Więcej szczegółów, FAQ i opis działania: [README po angielsku](../README.md). Licencja: [MIT](../LICENSE).
