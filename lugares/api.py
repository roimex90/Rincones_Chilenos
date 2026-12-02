from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from .geo import SANTIAGO_CENTRO, coord_valida, distancia_para_orden, limites_desde_query
from .models import LugarComida
from .permissions import LugarGuardianPermission
from .serializers import LugarComidaSerializer, ResenaSerializer
from usuarios.models import Favorito, Visita, baneo_activo


class LugarComidaViewSet(viewsets.ModelViewSet):
    queryset = LugarComida.objects.all().order_by("-creado_en")
    serializer_class = LugarComidaSerializer
    permission_classes = [LugarGuardianPermission]

    def get_permissions(self):
        if self.action in ("favorito", "visitado"):
            return [IsAuthenticated()]
        if self.action == "resenas" and self.request.method == "POST":
            return [IsAuthenticated()]
        if self.action == "desde_geoapify":
            return [AllowAny()]
        return super().get_permissions()

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        latitud = coord_valida(request.query_params.get("lat"))
        longitud = coord_valida(request.query_params.get("lon"))
        if latitud is None:
            latitud = SANTIAGO_CENTRO["latitud"]
        if longitud is None:
            longitud = SANTIAGO_CENTRO["longitud"]

        lugares = sorted(
            queryset,
            key=lambda lugar: distancia_para_orden(
                latitud, longitud, lugar.latitud, lugar.longitud
            ),
        )
        pagina = self.paginate_queryset(lugares)
        if pagina is not None:
            serializer = self.get_serializer(pagina, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(lugares, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=["post"], url_path="desde-geoapify")
    def desde_geoapify(self, request):
        place_id = str(request.data.get("place_id") or "").strip()
        if not place_id:
            return Response(
                {"error": "place_id es obligatorio."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tipo = request.data.get("tipo") or "restaurante"
        if tipo not in ("restaurante", "cafeteria"):
            tipo = "restaurante"

        lugar, _ = LugarComida.objects.update_or_create(
            place_id=place_id,
            defaults={
                "nombre": str(request.data.get("nombre") or "Lugar sin nombre")[:150],
                "direccion": str(request.data.get("direccion") or "Dirección no disponible")[:255],
                "comuna": str(request.data.get("comuna") or "")[:100],
                "region": str(request.data.get("region") or "")[:100],
                "tipo_cocina": "Cafetería" if tipo == "cafeteria" else "Restaurante",
                "tipo": tipo,
                "latitud": coord_valida(request.data.get("latitud")),
                "longitud": coord_valida(request.data.get("longitud")),
            },
        )
        serializer = LugarComidaSerializer(lugar, context={"request": request})
        return Response(serializer.data)

    @action(detail=True, methods=["get", "post"], url_path="resenas")
    def resenas(self, request, pk=None):
        lugar = self.get_object()
        if request.method == "GET":
            serializer = ResenaSerializer(lugar.resenas.all(), many=True)
            return Response(serializer.data)

        if baneo_activo(request.user):
            return Response(
                {"error": "Tu cuenta está baneada y no puede publicar reseñas."},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = ResenaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(lugar=lugar, autor=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="favorito")
    def favorito(self, request, pk=None):
        if baneo_activo(request.user):
            return Response(
                {"error": "Tu cuenta está baneada."},
                status=status.HTTP_403_FORBIDDEN,
            )
        lugar = self.get_object()
        registro = Favorito.objects.filter(usuario=request.user, lugar=lugar).first()
        if registro:
            registro.delete()
            activo = False
        else:
            Favorito.objects.create(usuario=request.user, lugar=lugar)
            activo = True
        return Response({
            "favorito": activo,
            "total_favoritos": request.user.favoritos.count(),
        })

    @action(detail=True, methods=["post"], url_path="visitado")
    def visitado(self, request, pk=None):
        if baneo_activo(request.user):
            return Response(
                {"error": "Tu cuenta está baneada."},
                status=status.HTTP_403_FORBIDDEN,
            )
        lugar = self.get_object()
        registro = Visita.objects.filter(usuario=request.user, lugar=lugar).first()
        if registro:
            registro.delete()
            activo = False
        else:
            Visita.objects.create(usuario=request.user, lugar=lugar)
            activo = True
        return Response({
            "visitado": activo,
            "total_visitados": request.user.visitas.count(),
        })

    def get_queryset(self):
        qs = super().get_queryset().prefetch_related("resenas__autor")
        region = self.request.query_params.get("region")
        comuna = self.request.query_params.get("comuna")
        search = self.request.query_params.get("search")
        tipo = self.request.query_params.get("tipo")

        if region:
            qs = qs.filter(region__icontains=region)
        if comuna:
            qs = qs.filter(comuna__icontains=comuna)
        if search:
            qs = qs.filter(nombre__icontains=search) | qs.filter(direccion__icontains=search)
        if tipo in ("restaurante", "cafeteria"):
            qs = qs.filter(tipo=tipo)
        limites = limites_desde_query(self.request.query_params)
        if limites:
            sur, norte, oeste, este = limites
            qs = qs.filter(
                latitud__gte=sur,
                latitud__lte=norte,
                longitud__gte=oeste,
                longitud__lte=este,
            )
        return qs

    def perform_create(self, serializer):
        if baneo_activo(self.request.user):
            raise PermissionDenied("Tu cuenta está baneada.")
        serializer.save(creado_por=self.request.user)
