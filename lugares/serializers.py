from guardian.shortcuts import get_perms
from rest_framework import serializers
from usuarios.models import Favorito, Visita
from .models import LugarComida, Resena


class ResenaSerializer(serializers.ModelSerializer):
    autor_username = serializers.CharField(source="autor.username", read_only=True)

    class Meta:
        model = Resena
        fields = [
            "id",
            "lugar",
            "autor",
            "autor_username",
            "calificacion",
            "comentario",
            "creado_en",
        ]
        read_only_fields = ["id", "lugar", "autor", "creado_en"]


class LugarComidaSerializer(serializers.ModelSerializer):
    creado_por_username = serializers.CharField(source="creado_por.username", read_only=True)
    permisos_usuario = serializers.SerializerMethodField()
    resenas = ResenaSerializer(many=True, read_only=True)
    promedio_resenas = serializers.SerializerMethodField()
    cantidad_resenas = serializers.SerializerMethodField()
    es_favorito = serializers.SerializerMethodField()
    es_visitado = serializers.SerializerMethodField()

    class Meta:
        model = LugarComida
        fields = [
            "id",
            "nombre",
            "direccion",
            "comuna",
            "region",
            "tipo_cocina",
            "place_id",
            "tipo",
            "calificacion",
            "latitud",
            "longitud",
            "creado_por",
            "creado_por_username",
            "permisos_usuario",
            "resenas",
            "promedio_resenas",
            "cantidad_resenas",
            "es_favorito",
            "es_visitado",
            "creado_en",
        ]
        read_only_fields = ["id", "creado_por", "creado_en"]

    def get_permisos_usuario(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return []
        return get_perms(request.user, obj)

    def get_promedio_resenas(self, obj):
        resenas = list(obj.resenas.all())
        if not resenas:
            return None
        return round(sum(r.calificacion for r in resenas) / len(resenas), 1)

    def get_cantidad_resenas(self, obj):
        return len(obj.resenas.all())

    def get_es_favorito(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return Favorito.objects.filter(usuario=request.user, lugar=obj).exists()

    def get_es_visitado(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return Visita.objects.filter(usuario=request.user, lugar=obj).exists()
