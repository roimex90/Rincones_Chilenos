from django.contrib import admin
from guardian.admin import GuardedModelAdmin
from .models import LugarComida


@admin.register(LugarComida)
class LugarComidaAdmin(GuardedModelAdmin):
    list_display = ("nombre", "comuna", "region", "tipo_cocina", "calificacion", "creado_por")