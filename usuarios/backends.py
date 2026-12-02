from django.contrib.auth import get_user_model
from django.contrib.auth.backends import BaseBackend
from django.db.models import Q

User = get_user_model()


class UsernameOrEmailBackend(BaseBackend):
    def authenticate(self, request, username=None, password=None, **kwargs):
        identificador = username or kwargs.get("username")
        if not identificador or password is None:
            return None
        user = User.objects.filter(
            Q(username__iexact=identificador) | Q(email__iexact=identificador)
        ).order_by("pk").first()
        if user and user.is_active and user.check_password(password):
            return user
        return None

    def get_user(self, user_id):
        try:
            return User.objects.get(pk=user_id)
        except User.DoesNotExist:
            return None
