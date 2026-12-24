"""Gera icones e splash do Android a partir do logo do iOS. Uso: python gerar-icones.py"""
from pathlib import Path
from PIL import Image

WEB = Path(__file__).resolve().parents[2]
FONTE = WEB / "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
RES = WEB / "android/app/src/main/res"
DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

logo = Image.open(FONTE).convert("RGB")
FUNDO = logo.getpixel((20, 20))
# O verde do simbolo tem G alto (>150) e o fundo tem G baixo (<30): G vira transparencia.
alfa = logo.getchannel("G").point(lambda g: max(0, min(255, round((g - 40) * 255 / 110))))
simbolo = logo.convert("RGBA")
simbolo.putalpha(alfa)
simbolo = simbolo.crop(alfa.point(lambda a: 255 if a > 128 else 0).getbbox())


def centrado(lado, fracao, cor=None, fundo=(0, 0, 0, 0)):
    """Simbolo no centro de um quadrado; o maior lado ocupa `fracao`."""
    f = lado * fracao / max(simbolo.size)
    s = simbolo.resize((round(simbolo.width * f), round(simbolo.height * f)), Image.LANCZOS)
    if cor:
        chapado = Image.new("RGBA", s.size, cor + (0,))
        chapado.putalpha(s.getchannel("A"))
        s = chapado
    tela = Image.new("RGBA", (lado, lado), fundo)
    tela.alpha_composite(s, ((lado - s.width) // 2, (lado - s.height) // 2))
    return tela


def salvar(img, *partes):
    p = RES.joinpath(*partes)
    p.parent.mkdir(parents=True, exist_ok=True)
    img.save(p)


for nome, d in DENS.items():
    # Adaptativo: 108dp, com a area segura num circulo de 66dp.
    salvar(centrado(round(108 * d), 0.46), f"mipmap-{nome}", "ic_launcher_foreground.png")
    salvar(centrado(round(108 * d), 0.46, (255, 255, 255)), f"mipmap-{nome}", "ic_launcher_monochrome.png")
    for arq in ("ic_launcher.png", "ic_launcher_round.png"):
        salvar(centrado(round(48 * d), 0.62, fundo=FUNDO + (255,)), f"mipmap-{nome}", arq)
    salvar(centrado(round(24 * d), 0.92, (255, 255, 255)), f"drawable-{nome}", "ic_stat_hercules.png")
    salvar(centrado(round(288 * d), 0.42), f"drawable-{nome}", "splash_icone.png")

print("fundo: #%02X%02X%02X" % FUNDO)
