from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from guardian.shortcuts import assign_perm


class LugarComida(models.Model):
    nombre = models.CharField(max_length=150)
    direccion = models.CharField(max_length=255)
    comuna = models.CharField(max_length=100)
    region = models.CharField(max_length=100)
    tipo_cocina = models.CharField(max_length=100, default="Chilena")
    place_id = models.CharField(max_length=255, null=True, blank=True, unique=True)
    tipo = models.CharField(
        max_length=20,
        choices=[("restaurante", "Restaurante"), ("cafeteria", "Cafetería")],
        default="restaurante",
    )
    calificacion = models.DecimalField(max_digits=2, decimal_places=1, default=4.5)
    latitud = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitud = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="lugares_creados",
        null=True,
        blank=True,
    )
    creado_en = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.nombre} ({self.comuna})"

    def save(self, *args, **kwargs):
        is_new = self.pk is None
        super().save(*args, **kwargs)
        if is_new and self.creado_por:
            assign_perm("lugares.change_lugarcomida", self.creado_por, self)
            assign_perm("lugares.delete_lugarcomida", self.creado_por, self)


class Resena(models.Model):
    lugar = models.ForeignKey(LugarComida, on_delete=models.CASCADE, related_name="resenas")
    autor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="resenas_escritas",
    )
    calificacion = models.DecimalField(
        max_digits=2,
        decimal_places=1,
        validators=[MinValueValidator(Decimal("0.5")), MaxValueValidator(5)],
    )
    comentario = models.TextField(max_length=1000)
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-creado_en"]

    def __str__(self):
        return f"Reseña de {self.autor} para {self.lugar}"
