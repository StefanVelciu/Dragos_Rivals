# Cum obții fișierul `DragosRivals.apk` (fără să instalezi nimic pe PC)

Proiectul include deja aplicația nativă Android (`android/`) și workflow-ul automat GitHub Actions (`.github/workflows/build-android-apk.yml`).

## Pași (durează ~3 minute)

1. **Creează un repository nou pe GitHub** (poate fi **Private** sau **Public**), ex. `dragos-rivals`.
2. **Încarcă toate fișierele proiectului** din folderul `Dragos Rivals` în repository-ul GitHub (inclusiv folderele `js/`, `android/` și `.github/`):
   - Prin **GitHub Desktop**, **Git CLI** (`git init`, `git add .`, `git commit -m "Initial"`, `git push`), sau direct din interfața web GitHub (*Upload files*).
3. **Descarcă APK-ul generat automat:**
   - Intră în tab-ul **Actions** din repository-ul tău GitHub.
   - Vei vedea workflow-ul **Build Dragos Rivals Android APK** rulând automat (sau îl poți porni oricând manual cu butonul **Run workflow**).
   - După ~1–2 minute, când devine verde ✅, dă click pe rulare și descarcă arhiva **`DragosRivals-APK`** din secțiunea **Artifacts**.
4. **Instalează pe telefonul / tableta Android:**
   - Dezarhivează fișierul **`DragosRivals.apk`** și copiază-l pe dispozitivul Android (sau descarcă-l direct de pe telefon din browser).
   - Atinge `DragosRivals.apk` și acceptă instalarea din surse necunoscute (*Install unknown apps* — necesar o singură dată pentru APK-uri din afara Play Store).

## Ce include APK-ul
- **100% Offline:** toate fișierele (`index.html`, `style.css`, `js/*`) sunt împachetate automat în APK și servite sigur prin `WebViewAssetLoader` (zero erori CORS pe ES Modules, zero permisiune de internet necesară).
- **Fullscreen Landscape nativ:** forțează automat modul `sensorLandscape`, ascunde barele Android (status/navigation) și ține ecranul aprins în timpul jocului.
- **Salvare locală permanentă:** High Score, Skin-uri deblocate și Setările Touch persistă între sesiuni.
- **Actualizare automată:** ori de câte ori modifici jocul și faci `push` pe GitHub, se generează automat un `DragosRivals.apk` nou cu ultimele modificări!
