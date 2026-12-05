# Must-Eat-Karten: von Figma in die App

Gilt für neue Karten und für Änderungen am Kartendesign.

## Wo die Karten liegen

- Figma-Datei **„Eat This“** (`p5XEjPCeGlgtXxhreeIgnB`), Seite **„Must Eats“**.
- Die Komponente **„Main“** ist die Banh-Mi-Karte (001). Jede andere Karte ist eine **Instanz** davon.
- Die Kartennummer unten rechts ist `mustEat.order` in Sanity. Sie läuft fortlaufend, ohne Lücken und ohne Doppelte.
- Eine Karte ist genau ein Must Eat an genau einem Spot. Keine eigenen Datensätze pro Filiale: Sie erscheinen im Profil-Deck mehrfach.

## Die Grundregel: Gestaltung nur in Main

Schrift, Schriftgröße, Positionen, Ecken, Fotorahmen und Ebenen werden **nur in Main** geändert. Dann übernehmen alle Karten die Änderung.

Auf einer einzelnen Karte ändert man nur ihren Inhalt:

| Ebene in der Karte | Inhalt |
| --- | --- |
| `Savoir` | Restaurant |
| `banh mi Vegan` | Gericht (Titel) |
| `Baguette, tofu, …` | Beschreibung, englisch, so wie sie auf der Karte steht |
| `001` | Kartennummer |
| `Schöneberg` | Bezirk |
| `Gemini_Generated_Image…` | Foto (Bildfüllung) |
| `Rectangle 13` / `Rectangle 14` | Rahmenfarbe / Flächenfarbe |

Alles andere auf einer Karte zu ändern, bricht die Vererbung für genau diese Eigenschaft. Das gilt auch für scheinbar harmlose Dinge: eine kleinere Titelgröße für einen langen Namen oder eine andere Schrift beim Eintippen. Danach zieht diese Karte bei einer Änderung an Main nicht mehr mit. Passt ein Titel nicht, wird Main angepasst (für alle) oder der Titel gekürzt.

## Neue Karte anlegen

1. **Foto freistellen.** Die Projektleitung macht das in Figma mit „Hintergrund entfernen“. Das ist besser als automatische Freisteller wie `nextjs/scripts/cover-cutout/cutout.swift` (Apple Vision) und lässt sich über die Schnittstelle nicht auslösen. Ablauf: Originalfotos in eine Section legen, die Projektleitung stellt sie frei, danach übernimmt Claude das freigestellte Rohbild in voller Auflösung (`download_assets` → `rawImages`). Es wird die Bildfüllung des Fotorahmens.
2. **Karte als Instanz von Main anlegen.** Eine bestehende Karte duplizieren (⌘D) oder eine Instanz aus Main ziehen. **Nie „Detach instance“.** Neue Karten kommen ans Ende der untersten Reihe.
3. **Inhalt setzen:** die fünf Texte, das Foto, beide Farben. Keine Schrift, keine Größe, keine Position.
4. **Die Projektleitung tippt die Texte in Figma Desktop.** Claude kann über die Figma-Schnittstelle Karten duplizieren, Fotos und Farben setzen, aber keine Texte: Dort fehlen die Adobe-Markenschriften. Texte, die Claude setzen soll, gehen nur über ein lokales Entwickler-Plugin, das die Projektleitung in Figma startet.

## Prüfen, ob die Vererbung intakt ist

Claude liest die Overrides aller Instanzen von Main über die Figma-Schnittstelle aus. Erlaubt sind nur diese Felder:

- `characters`, `styledTextSegments`: die Texte
- `fills` auf Foto und den beiden Farbflächen
- `exportSettings`, `locked`

Taucht etwas anderes auf (z. B. `fontName`, `fontSize`, `visible`, `opacity`), ist die Karte für diese Eigenschaft abgekoppelt. Einzeln zurücksetzen lässt sich so ein Override nicht, auch wenn der Wert gleich ist wie in Main. Es hilft nur, die Karte zurückzusetzen und den Inhalt neu zu setzen.

## Karten in die App bringen

Die App zeigt nicht die Figma-Datei, sondern exportierte Bilder. **Jede Änderung an Main oder an einer Karte ist erst nach Export und Einspielen live.**

1. **Export:** PNG in doppelter Größe (1026 × 1410), die Export-Einstellung steht auf jeder Karte. Ein Ordner, Dateiname = Kartennummer: `001.png`, `002.png`, …
   **Transparenz prüfen:** Außerhalb der runden Kartenkanten muss der Alphakanal 0 sein. Der MCP-Export kann die graue Figma-Section mitrendern, auch als PNG. In diesem Fall den SVG-Export auf die eigentliche Kartengruppe samt `defs` beschränken und daraus das transparente PNG rendern; keine Seiten- oder Section-Flächen übernehmen. Vor dem Einspielen auf hellem und farbigem Hintergrund prüfen.
   Wenn die Projektleitung nicht selbst exportiert, legt Claude doppelt große Kopien auf einer Hilfsseite an, exportiert Screenshots in voller Größe und löscht die Hilfsseite. Der Screenshot der Schnittstelle liefert höchstens die einfache Größe.
2. **Zuordnung:** `nextjs/scripts/data/must-eat-cards.json` hält pro Karte `order`, `file`, `spot`, `dish`, `descriptionEn` (Wortlaut der Karte) und `description` (deutsche Übersetzung).
3. **Neue Karte** (Sanity-Dokument und Firestore-Datensatz gibt es noch nicht): `scripts/curate-must-eats.ts --spec <json> --cards <ordner>`, erst `--dry-run`, dann `--apply`. Das legt Firestore, Storage und einen **Sanity-Draft** an. Publiziert wird nur, wenn die Projektleitung „setz das live“ sagt.
4. **Geänderte Bilder oder Texte** bestehender Karten: aus `nextjs/`
   ```
   npx tsx scripts/replace-must-eat-cards.ts --cards <ordner> --dry-run
   npx tsx scripts/replace-must-eat-cards.ts --cards <ordner> --apply
   ```
   Das Skript speichert eine unveränderliche private Kartenfassung und wählt sie im Sanity-Entwurf über `cardVersion` aus. Erst das Veröffentlichen dieses Entwurfs aktiviert die Änderung. Dafür braucht `--apply` einen Sanity-Write-Token.
   Der Probelauf muss jede Karte zuordnen (z. B. „39 von 39 Karten“). Nach `--apply` meldet ein zweiter Probelauf `changed: 0`.
   Für einen reinen Bild-/Logo-Austausch bei beiden Aufrufen `--images-only` ergänzen: Dann bleiben die vorhandenen Texte in Firestore erhalten.
   Im Studio gilt derselbe Ablauf: „Karte speichern“ bereitet die Fassung vor; „Veröffentlichen“ aktiviert Karteninhalt und Spot-Zuordnung zusammen. Alte Fassungen bleiben für noch gültige Cache-Antworten lesbar.
5. **Aufräumen** (optional): `scripts/prune-must-eat-images.ts --dry-run`, dann `--apply`. Das löscht alte Bilder, auf die nichts mehr zeigt, und prüft danach jede Karte. Danach gibt es keinen schnellen Rückweg zu den alten Bildern mehr.

Alle drei Skripte arbeiten mit `.env.local`, also auf **prod**.

## Nach dem Publizieren

`/restaurant/<slug>` und `/en/restaurant/<slug>` abrufen, bevor „live“ gemeldet wird. Kartenbilder sieht nur, wer angemeldet ist; als Gast bleibt die Karte verdeckt. Bilder können wegen Caching bis zu eine Stunde brauchen, bis sie überall neu sind.

## Spot dauerhaft schließen

1. App mit Archivunterstützung und das zugehörige Studio-Schema zuerst ausrollen.
2. Im selben Spot-Entwurf „Gibt es noch“ ausschalten, „Freischaltungen beendet am“ auf den Übergang in der App setzen und die Slugs der bisherigen Booster-Pack-Kategorien eintragen. Das Must-Eat-Dokument und seine Bildfassung bleiben veröffentlicht.
3. Nach Freigabe den Spot veröffentlichen. Auf DE und EN prüfen, dass der Spot aus dem aktiven Katalog verschwunden ist und ein Konto mit vorheriger Freischaltung die Karte im Album sieht. Ein Konto ohne vorherige Freischaltung erhält sie auch über ein später gekauftes Pack nicht.
