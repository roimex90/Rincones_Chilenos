from django.contrib.auth import get_user_model
from rest_framework import serializers

from usuarios.models import PerfilUsuario

User = get_user_model()


class UsuarioAdminSerializer(serializers.ModelSerializer):
    rut = serializers.CharField(required=False, allow_blank=True, max_length=12)
    nombre_completo = serializers.SerializerMethodField()
    baneado_hasta = serializers.SerializerMethodField()
    motivo_baneo = serializers.SerializerMethodField()
    esta_baneado = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "rut",
            "is_staff",
            "is_active",
            "date_joined",
            "nombre_completo",
            "baneado_hasta",
            "motivo_baneo",
            "esta_baneado",
        ]
        read_only_fields = [
            "id",
            "is_staff",
            "is_active",
            "date_joined",
            "nombre_completo",
            "baneado_hasta",
            "motivo_baneo",
            "esta_baneado",
        ]

    def _perfil(self, obj):
        perfil = getattr(obj, "perfil", None)
        if perfil is None:
            perfil, _ = PerfilUsuario.objects.get_or_create(usuario=obj)
        return perfil

    def to_representation(self, instance):
        self._perfil(instance)
        return super().to_representation(instance)

    def get_nombre_completo(self, obj):
        return f"{obj.first_name} {obj.last_name}".strip() or obj.username

    def get_baneado_hasta(self, obj):
        perfil = self._perfil(obj)
        if not perfil.baneado_hasta:
            return None
        return perfil.baneado_hasta.isoformat()

    def get_motivo_baneo(self, obj):
        return self._perfil(obj).motivo_baneo

    def get_esta_baneado(self, obj):
        return self._perfil(obj).esta_baneado

    def validate_username(self, value):
        valor = (value or "").strip()
        if not valor:
            raise serializers.ValidationError("El nombre de usuario es obligatorio.")
        qs = User.objects.filter(username__iexact=valor)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Ese nombre de usuario ya está en uso.")
        return valor

    def validate_email(self, value):
        valor = (value or "").strip().lower()
        if not valor:
            raise serializers.ValidationError("El correo electrónico es obligatorio.")
        qs = User.objects.filter(email__iexact=valor)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Ese correo electrónico ya está registrado.")
        return valor

    def update(self, instance, validated_data):
        rut = validated_data.pop("rut", serializers.empty)
        instance = super().update(instance, validated_data)
        perfil = self._perfil(instance)
        if rut is not serializers.empty:
            perfil.rut = (rut or "").strip()
            perfil.save(update_fields=["rut"])
        instance.perfil = perfil
        return instance
