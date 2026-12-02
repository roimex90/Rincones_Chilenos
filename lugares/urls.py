from django.urls import path
from rest_framework import routers
from .api import LugarComidaViewSet
from .views import autocomplete_zonas, buscar_lugares_geoapify

router = routers.DefaultRouter()
router.register("api/lugares", LugarComidaViewSet, "lugares")

urlpatterns = [
    path("api/maps/buscar/", buscar_lugares_geoapify, name="api_maps_buscar"),
    path("api/maps/autocomplete/", autocomplete_zonas, name="api_maps_autocomplete"),
] + router.urls