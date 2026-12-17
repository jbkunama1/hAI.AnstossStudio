# Audio & Asset Credits — ANSTOSS Studio

## Lizenzregel
ANSTOSS Studio verwendet ausschließlich vollständig lizenzfreie bzw. eigenständig per Web Audio API synthetisierte Klänge, Musikschleifen und Stadionatmosphären. Es werden keine realen Vereinshymnen, geschützten Fangesänge oder urheberrechtlich geschützten Stadionaufnahmen verwendet.

---

## Synthetisierte Audio-Bausteine (Web Audio API)

| Baustein / Modul | Quelle & Verfahren | Lizenz | Verwendung |
| :--- | :--- | :--- | :--- |
| Stadion-Grundrauschen (Crowd Bed) | Eigenentwicklung in `src/engine/sound.ts` (gefiltertes rosa/braunes Rauschen über Biquad-Bandpass) | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Laufende Tribünenkulisse, dynamisch gesteuert durch `src/engine/crowdAudio.ts` |
| Fangesänge & Stadionchor (Synth-Choir) | Eigenentwicklung in `src/engine/sound.ts` (gedämpfte Dreieck-/Sägezahn-Oszillatoren durch Formant-Bandpass + Rhythmus-Trommeln) | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Dynamische Stadiongesänge bei guter Stimmung & Auslastung |
| Torjubel, Raunen & Pfeifkonzert | Eigenentwicklung in `src/engine/sound.ts` (Noise-Crescendo + modulierte Pfiff-Oszillatoren) | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Spielereignisse (`GOAL`, `CHANCE`, `SAVE`, `YELLOW`, `RED`, `HALFTIME`, `FULLTIME`) |
| Schiedsrichterpfiff & Pyro-Zischen / Stadiondurchsage | Eigenentwicklung in `src/engine/sound.ts` (FM-Sinus-Triller, Hochpass-Rauschen, Zweiklang-Gong) | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Anpfiff, Abpfiff, Karten und `FAN_INCIDENT` |
| Menü-Musikschleife (`MENU`) | Eigenentwicklung Step-Sequencer in `src/engine/sound.ts` | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Startmenü (`StartMenu.tsx`) nach erster Nutzerinteraktion |
| Büro-Musikschleife (`OFFICE`) | Eigenentwicklung Step-Sequencer in `src/engine/sound.ts` | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Managerbüro & Taktikansichten (`OFFICE`) |
| Spieltags-Intro (`MATCHDAY_INTRO`) | Eigenentwicklung Step-Sequencer in `src/engine/sound.ts` | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Vor dem Anpfiff (`PRE_MATCH` in `MatchdayView.tsx`) |
| Saisonende-Fanfaren (`SEASON_CHAMPION`, `SEASON_RELEGATION`, `SEASON_COMPLETE`) | Eigenentwicklung Step-Sequencer in `src/engine/sound.ts` | CC0 / Eigenentwicklung (Apache-2.0 im Projekt) | Saisonabschluss & Pokalsieg (`SeasonEndModal.tsx`) |

---

## Optionale externe Audio-Dateien (`src/assets/audio/`)
Falls optionale `.ogg`- oder `.mp3`-Dateien in `src/assets/audio/` abgelegt werden (z. B. `menu.ogg`, `office.ogg`, `matchday_intro.ogg`, `crowd_bed.ogg`), müssen diese ebenfalls unter **CC0 / Public Domain** oder einer freien Lizenz ohne Namensnennungsbeschränkung stehen und hier in `CREDITS.md` mit Dateiname, Urheber und exakter Lizenz dokumentiert werden. Standardmäßig arbeitet die Anwendung ohne externe Audio-Dateien per vollständiger Echtzeit-Synthese.
