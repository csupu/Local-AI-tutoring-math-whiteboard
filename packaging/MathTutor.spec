# Build with scripts/build-windows.ps1. Makes a folder with MathTutor.exe that needs no Python or Node.
from pathlib import Path

ROOT = Path(SPECPATH).parent
a = Analysis(
    [str(ROOT / "backend" / "main.py")],
    pathex=[str(ROOT / "backend")],
    datas=[(str(ROOT / "frontend" / "dist"), "site"), (str(ROOT / "LICENSE"), ".")],
    hiddenimports=["uvicorn.logging", "uvicorn.loops.auto", "uvicorn.protocols.http.auto", "uvicorn.protocols.websockets.auto", "uvicorn.lifespan.on"],
    excludes=["tkinter", "matplotlib", "numpy", "IPython", "pytest"],
)
exe = EXE(PYZ(a.pure), a.scripts, exclude_binaries=True, name="MathTutor", console=False, icon=str(ROOT / "packaging" / "MathTutor.ico"))
COLLECT(exe, a.binaries, a.datas, name="MathTutor")
