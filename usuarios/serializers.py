from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .models import PerfilUsuario

User = get_user_model()


class PerfilUsuarioSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="usuario.username", read_only=True)
    email = serializers.CharField(source="usuario.email", read_only=True)
    first_name = serializers.CharField(source="usuario.first_name", read_only=True)
    last_name = serializers.CharField(source="usuario.last_name", read_only=True)
    is_staff = serializers.BooleanField(source="usuario.is_staff", read_only=True)
    total_favoritos = serializers.SerializerMethodField()
    total_visitados = serializers.SerializerMethodField()
    favoritos = serializers.SerializerMethodField()
    visitados = serializers.SerializerMethodField()

    class Meta:
        model = PerfilUsuario
        fields = [
            "username",
            "email",
            "first_name",
            "last_name",
            "rut",
            "is_staff",
            "total_favoritos",
            "total_visitados",
            "favoritos",
            "visitados",
        ]
        read_only_fields = ["usuario"]

    def _lugar_data(self, lugar):
        return {
            "id": lugar.id,
            "nombre": lugar.nombre,
            "comuna": lugar.comuna,
            "region": lugar.region,
        }

    def get_total_favoritos(self, obj):
        return obj.usuario.favoritos.count()

    def get_total_visitados(self, obj):
        return obj.usuario.visitas.count()

    def get_favoritos(self, obj):
        registros = obj.usuario.favoritos.select_related("lugar").order_by("-creado_en")
        return [self._lugar_data(registro.lugar) for registro in registros]

    def get_visitados(self, obj):
        registros = obj.usuario.visitas.select_related("lugar").order_by("-creado_en")
        return [self._lugar_data(registro.lugar) for registro in registros]


class RegistroSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)
    password_confirmation = serializers.CharField(write_only=True)
    rut = serializers.CharField(required=False, allow_blank=True, max_length=12)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "rut",
            "password",
            "password_confirmation",
        ]
        extra_kwargs = {
            "username": {"validators": [UnicodeUsernameValidator()]},
            "email": {"required": True},
            "first_name": {"required": True, "allow_blank": False},
            "last_name": {"required": True, "allow_blank": False},
        }

    def validate_username(self, value):
        valor = value.strip()
        if User.objects.filter(username__iexact=valor).exists():
            raise serializers.ValidationError("Ese nombre de usuario ya está en uso.")
        return valor

    def validate_email(self, value):
        valor = value.strip().lower()
        if not valor:
            raise serializers.ValidationError("El correo electrónico es obligatorio.")
        if User.objects.filter(email__iexact=valor).exists():
            raise serializers.ValidationError("Ese correo electrónico ya está registrado.")
        return valor

    def validate_first_name(self, value):
        valor = value.strip()
        if not valor:
            raise serializers.ValidationError("El nombre es obligatorio.")
        return valor

    def validate_last_name(self, value):
        valor = value.strip()
        if not valor:
            raise serializers.ValidationError("El apellido es obligatorio.")
        return valor

    def validate_rut(self, value):
        return (value or "").strip()

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirmation"]:
            raise serializers.ValidationError({
                "password_confirmation": "Las contraseñas no coinciden."
            })
        usuario = User(
            username=attrs["username"],
            email=attrs["email"],
            first_name=attrs["first_name"],
            last_name=attrs["last_name"],
        )
        password_validation.validate_password(attrs["password"], user=usuario)
        return attrs

    def create(self, validated_data):
        validated_data.pop("password_confirmation")
        rut = validated_data.pop("rut", "")
        usuario = User.objects.create_user(**validated_data)
        PerfilUsuario.objects.create(usuario=usuario, rut=rut)
        return usuario


class TokenObtainPairSerializerPersonalizado(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)
        usuario = self.user
        perfil, _ = PerfilUsuario.objects.get_or_create(usuario=usuario)
        if perfil.baneado_hasta and perfil.baneado_hasta > timezone.now():
            motivo = perfil.motivo_baneo or "Incumplimiento de las normas de la comunidad."
            hasta = timezone.localtime(perfil.baneado_hasta).strftime("%d-%m-%Y %H:%M")
            raise AuthenticationFailed(
                f"Tu cuenta está baneada hasta el {hasta}. Motivo: {motivo}"
            )
        data.update({
            "username": usuario.username,
            "email": usuario.email,
            "first_name": usuario.first_name,
            "last_name": usuario.last_name,
            "rut": perfil.rut,
            "is_staff": usuario.is_staff,
        })
        return data
