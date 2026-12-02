from django.conf import settings
from django.db import models
from django.utils import timezone


class PerfilUsuario(models.Model):
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="perfil",
    )
    rut = models.CharField(max_length=12, blank=True)
    baneado_hasta = models.DateTimeField(null=True, blank=True)
    motivo_baneo = models.TextField(blank=True)
    creado_en = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Perfil de {self.usuario.username}"

    @property
    def esta_baneado(self):
        return bool(self.baneado_hasta and self.baneado_hasta > timezone.now())


def baneo_activo(usuario):
    if not usuario or not usuario.is_authenticated:
        return False
    perfil = getattr(usuario, "perfil", None)
    if perfil is None:
        perfil = PerfilUsuario.objects.filter(usuario=usuario).first()
    return bool(perfil and perfil.esta_baneado)


class Favorito(models.Model):
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="favoritos",
    )
    lugar = models.ForeignKey(
        "lugares.LugarComida",
        on_delete=models.CASCADE,
        related_name="favoritos",
    )
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["usuario", "lugar"],
                name="favorito_unico_por_usuario",
            )
        ]

    def __str__(self):
        return f"{self.usuario} -> {self.lugar}"


class Visita(models.Model):
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="visitas",
    )
    lugar = models.ForeignKey(
        "lugares.LugarComida",
        on_delete=models.CASCADE,
        related_name="visitas",
    )
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["usuario", "lugar"],
                name="visita_unica_por_usuario",
            )
        ]

    def __str__(self):
        return f"{self.usuario} visitó {self.lugar}"
