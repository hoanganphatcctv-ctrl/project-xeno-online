@echo off
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
title PROJECT XENO - DEPLOY AN TOAN LEN GITHUB VA VERCEL
pushd "%~dp0"
set "PATH=C:\Program Files\Git\cmd;C:\Program Files\Git\bin;C:\Program Files\nodejs;%LOCALAPPDATA%\Programs\Git\cmd;%LOCALAPPDATA%\Programs\nodejs;%PATH%"

echo ========================================================
echo PROJECT XENO: RELOADED - DEPLOY AN TOAN LEN GITHUB ^& VERCEL
echo ========================================================
echo.

:: KIEM TRA GIT TRUOC KHI CHAY
where git >nul 2>&1
if errorlevel 1 goto NO_GIT
goto GIT_OK

:NO_GIT
echo [LOI] May tinh nay CHUA CAI DAT GIT!
echo Khong the day code len GitHub va Vercel neu thieu Git.
echo.
echo Cach khac phuc nhanh (chi mat 1 phut):
echo   1. Chay bo cai dat co san trong thu muc Tools:
echo      "%~dp0..\Tools\Git-2.56.0.4-64-bit.exe"
echo   2. Bam Next lien tuc de cai dat xong, sau do chay lai deploy_nhanh.bat!
echo.
if exist "%~dp0..\Tools\Git-2.56.0.4-64-bit.exe" (
    set /p "OPEN_GIT=Ban co muon mo ngay bo cai dat Git trong Tools khong (Y/N)? "
    if /i "!OPEN_GIT!"=="Y" start "" "%~dp0..\Tools\Git-2.56.0.4-64-bit.exe"
)
echo.
pause
popd
exit /b 1

:GIT_OK

:: BUOC 1: Dong goi & bao ve ma nguon local (Auto-Sync 2 chieu root <-> frontend va Backup)
echo [1/4] Dong goi dist va bao ve ma nguon local...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\build_minified.ps1"
if errorlevel 1 (
    echo [Canh bao] build_minified.ps1 bao loi, dang thu Node fallback...
    where node >nul 2>&1
    if errorlevel 1 (
        echo [LOI] Khong tim thay Node.js de chay fallback! Hay cai "%~dp0..\Tools\node-v24.22.1-x64.msi".
        pause
        popd
        exit /b 1
    )
    call node build.cjs
    pushd frontend
    call node build.cjs
    popd
)

:: Dam bao co Git Author tren may moi de khong bao loi khi commit
for /f "delims=" %%i in ('git config user.name 2^>nul') do set "GIT_UNAME=%%i"
if not defined GIT_UNAME (
    git config user.name "hoanganphatcctv-ctrl"
)
for /f "delims=" %%i in ('git config user.email 2^>nul') do set "GIT_UEMAIL=%%i"
if not defined GIT_UEMAIL (
    git config user.email "326910687+hoanganphatcctv-ctrl@users.noreply.github.com"
)

:: BUOC 2: Dong bo an toan tu GitHub remote (uu tien tuyet doi code local)
echo.
echo [2/4] Dong bo an toan tu GitHub origin main (-X ours)...
git pull origin main -X ours --no-rebase --no-edit
if errorlevel 1 (
    echo [Thong bao] Khong the pull tu remote hoac dang o ban moi nhat. Tiep tuc...
)

:: BUOC 3: Dong goi lai dist lan cuoi sau khi dong bo
echo.
echo [3/4] Dong goi lai dist va sinh game.min.js moi nhat cho Vercel...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\build_minified.ps1"
if errorlevel 1 (
    echo [LOI] Build that bai o Buoc 3! Huy push de bao ve ban production.
    pause
    popd
    exit /b 1
)

:: BUOC 4: Commit va Push len GitHub
echo.
echo [4/4] Luu tru thay doi va day len GitHub (origin main)...
git add -A
git diff --cached --quiet
if errorlevel 1 (
    git commit -m "feat(deploy): update latest game build [%date% %time%]"
    if errorlevel 1 (
        echo [LOI] git commit that bai! Kiem tra thong bao o tren.
        pause
        popd
        exit /b 1
    )
) else (
    echo [Thong bao] Khong co thay doi moi de commit, dang kiem tra push...
)

git push origin main
if errorlevel 1 (
    echo.
    echo ========================================================
    echo [LOI] PUSH LEN GITHUB THAT BAI!
    echo - Neu day la may moi, hay dang nhap tai khoan GitHub khi cua so hien ra.
    echo - Hoac kiem tra lai ket noi mang / quyen truy cap repo GitHub.
    echo ========================================================
    echo.
    pause
    popd
    exit /b 1
)

echo.
echo ========================================================
echo THANH CONG! Code moi nhat da duoc day len GitHub va Vercel.
echo Vercel dang tu dong deploy tai:
echo https://project-xeno-online.vercel.app
echo ========================================================
echo.
pause
popd
