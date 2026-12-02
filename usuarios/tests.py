from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

User = get_user_model()


class RegistroTests(APITestCase):
    def test_registro_guarda_todos_los_datos(self):
        respuesta = self.client.post(reverse("api_registro"), {
            "username": "juanperez",
            "email": "juan@gmail.com",
            "first_name": "Juan",
            "last_name": "Perez",
            "password": "Rincon2026!Seguro",
            "password_confirmation": "Rincon2026!Seguro",
        }, format="json")

        self.assertEqual(respuesta.status_code, 201)
        usuario = User.objects.get(username="juanperez")
        self.assertEqual(usuario.email, "juan@gmail.com")
        self.assertEqual(usuario.first_name, "Juan")
        self.assertEqual(usuario.last_name, "Perez")
        self.assertTrue(usuario.check_password("Rincon2026!Seguro"))
        self.assertNotIn("password", respuesta.data)

    def test_registro_rechaza_contraseñas_distintas(self):
        respuesta = self.client.post(reverse("api_registro"), {
            "username": "juanperez",
            "email": "juan@gmail.com",
            "first_name": "Juan",
            "last_name": "Perez",
            "password": "Rincon2026!Seguro",
            "password_confirmation": "Rincon2026!Distinto",
        }, format="json")

        self.assertEqual(respuesta.status_code, 400)
        self.assertIn("password_confirmation", respuesta.data)

    def test_registro_rechaza_correo_duplicado(self):
        User.objects.create_user(
            username="otro",
            email="juan@gmail.com",
            password="Rincon2026!Seguro",
        )
        respuesta = self.client.post(reverse("api_registro"), {
            "username": "juanperez",
            "email": "JUAN@gmail.com",
            "first_name": "Juan",
            "last_name": "Perez",
            "password": "Rincon2026!Seguro",
            "password_confirmation": "Rincon2026!Seguro",
        }, format="json")

        self.assertEqual(respuesta.status_code, 400)
        self.assertIn("email", respuesta.data)


class TokenTests(APITestCase):
    def test_login_funciona_con_correo(self):
        User.objects.create_user(
            username="juanperez",
            email="juan@gmail.com",
            password="Rincon2026!Seguro",
        )
        respuesta = self.client.post(reverse("token_obtain_pair"), {
            "username": "JUAN@gmail.com",
            "password": "Rincon2026!Seguro",
        }, format="json")

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta.data["username"], "juanperez")
        self.assertFalse(respuesta.data["is_staff"])
        self.assertIn("access", respuesta.data)

    def test_login_funciona_con_usuario(self):
        User.objects.create_user(
            username="juanperez",
            email="juan@gmail.com",
            password="Rincon2026!Seguro",
        )
        respuesta = self.client.post(reverse("token_obtain_pair"), {
            "username": "juanperez",
            "password": "Rincon2026!Seguro",
        }, format="json")

        self.assertEqual(respuesta.status_code, 200)
        self.assertEqual(respuesta.data["username"], "juanperez")


class PaginasAuthTests(APITestCase):
    def test_pagina_login(self):
        respuesta = self.client.get(reverse("pagina_login"))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-page="auth"')
        self.assertContains(respuesta, 'data-auth-mode="login"')
        self.assertContains(respuesta, 'id="authForm"')

    def test_pagina_registro(self):
        respuesta = self.client.get(reverse("pagina_registro"))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-auth-mode="register"')
        self.assertContains(respuesta, 'id="authPasswordConfirmation"')

    def test_pagina_dashboard(self):
        respuesta = self.client.get(reverse("usuario_dashboard"))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-page="dashboard"')
        self.assertContains(respuesta, 'id="dashboardNombre"')
