from rest_framework import permissions


class LugarGuardianPermission(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        if request.method in ("PUT", "PATCH"):
            return request.user.has_perm("lugares.change_lugarcomida", obj)
        if request.method == "DELETE":
            return request.user.has_perm("lugares.delete_lugarcomida", obj)
        return False