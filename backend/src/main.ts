import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { ValidationPipe } from "@nestjs/common";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { validateEnv } from "./common/config/validate-env";

async function bootstrap() {
  // Antes de crear la app: si falta una variable obligatoria o quedó un
  // secreto de ejemplo sin cambiar en producción, mejor que truene aquí,
  // con un mensaje claro, que a mitad de la primera request de un cliente.
  validateEnv();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Railway pone el tráfico detrás de su propio proxy (un solo salto)
  // antes de llegar aquí. Sin esto, Express ve a Railway como el origen
  // de cada request — @nestjs/throttler (ver ThrottlerModule en
  // app.module.ts) termina contando los intentos de TODOS los usuarios
  // como si fueran uno solo, así que varios inicios de sesión seguidos de
  // personas distintas bloquean a todo el mundo. `1` confía solo en ese
  // primer salto (la cabecera X-Forwarded-For de Railway), no en una
  // cadena arbitraria que cualquiera podría falsificar.
  app.set("trust proxy", 1);

  // Las fotos de evidencia (Fase 15) ya no se sirven desde este servidor:
  // viven en Supabase Storage (ver storage/storage.service.ts) y el
  // frontend las carga directo desde ahí, así que no hace falta
  // useStaticAssets ni el ajuste de crossOriginResourcePolicy que eso
  // requería.
  app.use(helmet());

  // En desarrollo, sin FRONTEND_URL definida, se permite cualquier origen
  // (más simple para trabajar en local). En producción, restringido
  // explícitamente al dominio real del frontend — dejarlo abierto ahí
  // sería aceptar requests autenticadas desde cualquier sitio web.
  const frontendUrl = process.env.FRONTEND_URL;
  app.enableCors({
    origin: frontendUrl ? frontendUrl.split(",") : true,
    credentials: true,
    // Sin esto, el navegador recibe la cabecera pero se la oculta a
    // `fetch()` por ser una respuesta cross-origin (frontend y backend
    // viven en dominios distintos) — api.ts la lee para nombrar el
    // archivo descargado con el nombre real que arma el backend (ej. con
    // fecha), y sin exponerla silenciosamente cae al nombre de repuesto.
    exposedHeaders: ["Content-Disposition"],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // descarta campos no declarados en el DTO
      forbidNonWhitelisted: true, // rechaza el request si envían campos extra
      transform: true, // convierte payloads a instancias de la clase del DTO
    }),
  );

  app.setGlobalPrefix("api");

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`API escuchando en http://localhost:${port}/api`);
}
bootstrap();
