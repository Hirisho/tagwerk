# Tagwerk

Produktivitäts-App fürs iPhone als PWA (Web-App, die sich wie eine echte App installieren lässt).
Routinen und Aufgaben abhaken, Serien verfolgen, mit Fokus-Timer arbeiten. Läuft offline, alle Daten bleiben auf dem Gerät.

## Was sie kann

- **Routinen:** täglich (z. B. „Bett machen“) oder an bestimmten Wochentagen (z. B. Mo, Mi, Fr). Erscheinen automatisch an jedem passenden Tag.
- **Aufgaben:** einmalig an einem Datum, oder ohne Datum (bleibt stehen, bis erledigt). Nicht Erledigtes von früheren Tagen landet heute unter „Liegengeblieben“.
- **Abhaken** per Tipp, die Strichliste oben zeigt den Tagesstand. Vergangene Tage lassen sich nachtragen, zukünftige nicht.
- **Wochenleiste** zum Blättern, mit Fortschritt pro Tag.
- **Priorität** (! bis !!!), **Kategorien** mit Farbe und Filter, **Unteraufgaben** (alle abgehakt = Aufgabe erledigt), **Notiz**.
- **Serien:** aktuelle Serie und Rekord pro Routine. Ein noch offenes Heute bricht die Serie nicht.
- **Statistik:** Woche als Balken, letzte 12 Wochen als Karo-Raster, Quote der letzten 30 Tage, perfekte Tage, Fokus-Minuten.
- **Fokus-Timer:** Pomodoro (25/5, lange Pause nach 4 Runden, alles einstellbar), mit Aufgabe verknüpfbar.
- **Erinnerungen:** Uhrzeit pro Aufgabe, Hinweis in der App und Export als Kalender-Termin mit Wecker (.ics).
- **Hell/Dunkel**, Backup als JSON exportieren und laden.

## Aufs iPhone bringen (GitHub Pages, kostenlos)

1. Auf github.com ein neues Repository `tagwerk` anlegen. **Öffentlich**, denn GitHub Pages ist im Gratis-Konto nur für öffentliche Repos. Das ist okay: Im Repo liegt nur der Code, deine Aufgaben liegen nur auf dem iPhone.
2. Im Terminal auf dem Mac:
   ```bash
   cd ~/DEV/tagwerk
   git init
   git add .
   git commit -m "Tagwerk 1.0"
   git branch -M main
   git remote add origin git@github.com:DEIN-NAME/tagwerk.git
   git push -u origin main
   ```
3. Im Repo: **Settings → Pages → Build and deployment → Source: „Deploy from a branch“ → Branch `main`, Ordner `/ (root)` → Save.** Nach 1 bis 2 Minuten läuft die App unter `https://DEIN-NAME.github.io/tagwerk/`.
4. Auf dem iPhone den Link in **Safari** öffnen → **Teilen** → **Zum Home-Bildschirm** → Hinzufügen.
5. Fertig. Nach dem ersten Öffnen läuft sie auch ohne Internet.

### Lokal testen (auf dem Mac)

```bash
cd ~/DEV/tagwerk
python3 -m http.server 8080
```
Dann `http://localhost:8080` im Browser öffnen. Der Service Worker (Offline-Modus) läuft nur auf `localhost` oder über `https`, nicht über die IP-Adresse im WLAN.

### Neue Version veröffentlichen

1. In `sw.js` die Zeile `const VERSION = "tagwerk-v1.0.0";` hochzählen (sonst bleibt die alte Version im Cache).
2. Commit und Push. Beim nächsten Öffnen zeigt die App „Neue Version verfügbar“ → „Neu laden“.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `index.html` | Grundgerüst, iPhone-Einstellungen, Sicherheitsregeln (CSP) |
| `manifest.webmanifest` | Name, Icons, Start als eigene App |
| `sw.js` | Service Worker: speichert die App-Dateien für den Offline-Betrieb |
| `css/style.css` | Aussehen (kariertes Heft, Hell/Dunkel) |
| `js/dates.js` | Datums-Helfer (lokale Tage, Wochentage, Zeitumstellung) |
| `js/store.js` | Datenmodell, Laden, Speichern, Prüfen von Importen |
| `js/logic.js` | Welche Aufgabe an welchem Tag, Abhaken, Serien, Quoten, fällige Erinnerungen |
| `js/reminders.js` | Kalender-Datei (.ics), Teilen, Mitteilungen |
| `js/timer.js` | Fokus-Timer |
| `js/app.js` | Alle Bildschirme und die Bedienung |
| `tests/logic.test.mjs` | Tests für Datum, Planung, Serien, Import, .ics |

Tests starten: `npm test` (braucht nur Node, keine Pakete).

## Wie es funktioniert (kurz)

- **Datenmodell:** Jede Aufgabe hat einen Typ (`daily`, `weekly`, `once`). Der Erledigt-Status steht getrennt im `log`: bei Routinen pro Tag (`log[id]["2026-12-17"]`), bei Einmaligem einmal (`log[id].once`). So kann dieselbe Routine an jedem Tag neu abgehakt werden.
- **Tage als Text `JJJJ-MM-TT` in Ortszeit.** Nicht `toISOString()`, das rechnet in UTC und liefert nach Mitternacht noch den Vortag. Tage werden über den Kalender addiert, nicht über Millisekunden, damit die Zeitumstellung nichts verschiebt.
- **Serie:** vom heutigen Tag rückwärts alle geplanten Tage zählen, bis einer fehlt. Freie Tage einer Wochentags-Routine werden übersprungen.
- **Timer:** speichert die Endzeit statt Sekunden zu zählen. iOS pausiert Web-Apps im Hintergrund, beim Zurückkommen stimmt die Zeit trotzdem.
- **Offline:** Der Service Worker liefert die App-Dateien aus dem Cache („Cache first“).

## Sicherheit und Datenschutz

- **Kein XSS:** Nutzertext kommt nur über `textContent` ins HTML, nie über `innerHTML`. Ein Titel wie `<img onerror=…>` bleibt reiner Text.
- **Content-Security-Policy** in `index.html`: nur Dateien von der eigenen Seite, keine fremden Skripte, kein Inline-Skript.
- **Import wird geprüft:** Ein geladenes Backup wird Feld für Feld kontrolliert (Typen, Längen, gültige Daten), Unbekanntes fliegt raus.
- **Keine Tracker, keine externen Schriften, kein Server.** Die Schrift (Bricolage Grotesque, SIL Open Font License) liegt im Projekt.
- Daten liegen im `localStorage` des iPhones. Sie sind weg, wenn du die App vom Home-Bildschirm löschst. Darum ab und zu **Backup exportieren** (z. B. nach iCloud Drive).
- Keine Passwörter oder Kontodaten in Notizen schreiben, sie liegen unverschlüsselt auf dem Gerät.

## Grenzen

- **Erinnerungen bei geschlossener App** gehen in einer PWA nur mit Web Push und eigenem Server. Bis dahin: Aufgabe mit Uhrzeit → „In Kalender“ → Datei in der Dateien-App antippen → „Hinzufügen“.
- **Kein Sync** zwischen Geräten (bewusst, alles bleibt lokal).
- **Keine Home-Screen-Widgets**, die gibt es nur für native Apps.

## Ideen für Version 2

- Web Push über einen kleinen Server (z. B. Cloudflare Worker mit Zeitplan)
- Sortieren per Ziehen, „alle X Tage“ als Wiederholung
- Als native App mit Capacitor (lokale Mitteilungen, Widgets), dafür Xcode auf dem Mac
