<div align="center">

# Commission Suite

### Tu estudio de comisiones, en una sola ventana.

Proyectos, clientes, cobros, tiempo y archivos, sin hojas de cálculo ni notas sueltas.

[![Descargar para Windows](https://img.shields.io/badge/Descargar-Windows_10%2F11-0a84ff?style=for-the-badge&logo=windows)](https://github.com/StevanOrtiz/commission-suite/releases/latest)

[![Versión](https://img.shields.io/github/v/release/StevanOrtiz/commission-suite?label=versi%C3%B3n)](https://github.com/StevanOrtiz/commission-suite/releases/latest)
[![CI](https://github.com/StevanOrtiz/commission-suite/actions/workflows/ci.yml/badge.svg)](https://github.com/StevanOrtiz/commission-suite/actions/workflows/ci.yml)

![Inicio de Commission Suite](docs/screenshots/inicio.png)

</div>

## Deja de perseguir tus propios proyectos

Si trabajas por comisiones, ya conoces el problema: entregas que se cruzan, anticipos sin anotar, clientes esperando noticias. Commission Suite te muestra **qué hacer hoy, quién te debe y qué se entrega pronto**.

- **Tus datos son tuyos.** Se guardan en tu computadora. Sin cuentas ni suscripciones.
- **Funciona sin internet.**
- **Se actualiza sola**, con instaladores firmados.

## Todo el trabajo a la vista

Kanban, lista, calendario, entregados y clientes: el mismo trabajo desde el ángulo que necesites.

![Tablero Kanban](docs/screenshots/proyectos.png)

## Cada proyecto, completo

Precio, anticipo, saldo, pasos, referencias, notas del cliente e historial en una página. Exporta el resumen a PDF cuando el cliente lo pida.

![Página de un proyecto](docs/screenshots/proyecto.png)

## Sabe cuánto vale tu hora

Facturado frente a cobrado, clientes que más aportan, tiempos de entrega y tarifa real por hora. Exportable a CSV.

![Analíticas](docs/screenshots/analiticas.png)

## Convierte archivos sin subirlos a ningún sitio

Conversor integrado con barra de progreso e historial de 7 días.

| Tipo | De | A |
|---|---|---|
| Imágenes | PNG, JPG, WebP, SVG, GIF | JPG, PNG, WebP, AVIF, MP4 |
| Documentos | PDF, DOCX, DOC, XLSX, CSV, JSON, PPTX, TXT, RTF, ODT | PDF, DOCX, TXT, HTML, Markdown, XLSX, CSV, JSON, PNG |
| Audio | MP3, M4A | MP3, WAV, OGG, AAC, FLAC |
| 3D | FBX, OBJ | GLB, GLTF, OBJ, FBX, STL |

![Conversor de archivos](docs/screenshots/herramientas.png)

Algunas conversiones usan programas gratuitos que se instalan aparte: [FFmpeg](https://ffmpeg.org) (imágenes, audio y video), [LibreOffice](https://www.libreoffice.org) (documentos de oficina) y [Blender](https://www.blender.org) (3D). La app te avisa cuál falta. Desde PDF a DOCX o HTML se conserva el texto, no el diseño.

## Y además

- **Modo Enfoque** que registra el tiempo en cada proyecto.
- **Captura rápida** desde cualquier programa con `Ctrl+Shift+Space`.
- **Recordatorios** de entregas y de actualizaciones pendientes al cliente.
- **Copias de seguridad** diarias y papelera de 30 días.
- **Tu fondo, tu estilo:** interfaz de vidrio, tema claro u oscuro y animaciones ajustables.
- **Español e inglés.**
- **Asistentes de IA:** servidor [MCP](mcp-server/README.md) para consultar y crear proyectos.

## Empieza en un minuto

1. Descarga el instalador `.exe` desde [la última versión](https://github.com/StevanOrtiz/commission-suite/releases/latest).
2. Ejecútalo. Windows puede mostrar un aviso de SmartScreen porque el instalador no tiene certificado de Microsoft: **Más información → Ejecutar de todas formas**.
3. Crea tu primer proyecto.

---

<details>
<summary><b>Para desarrolladores</b></summary>

Tauri 2, React 19, TypeScript y SQLite. Necesitas Node 24 y Rust estable.

```bash
npm ci
npm run tauri dev
npm test && npm run test:e2e
```

</details>

## Licencia

Código abierto bajo la [licencia MIT](LICENSE).
