# Prueba de carga de adjuntos

Usá una carpeta descartable de **test**, con permiso para subir y relacionar documentos. No limpies adjuntos existentes. El lote original de Damián no estuvo disponible: los resultados de abajo corresponden a archivos de prueba, no a ese incidente.

## En el navegador

1. Armá nueve JPEG con nombres diferentes. Podés usar copias de `ux-ui/tipos.jpeg` y `ux-ui/Presupuesto Taller.jpeg`; incluí nombres con tildes, espacios y extensiones `.JPG` y `.jpeg`. Para el PDF multipart, usá `ux-ui/fichas tecnicas.pdf`.
2. En **Presupuesto → Agregar archivos** subí las nueve fotos. Repetí en **Gestión del Trámite → Fotos → Agregar items**, con el orden invertido. Elegí la categoría **Otro** cuando corresponda. Cargá el PDF en Presupuesto y en el bloque **Documentos** de Tramitación.
3. Navegá fuera de la carpeta y volvé a abrirla. Contá nueve fotos y un PDF nuevos en cada solapa. En Tramitación los archivos están separados en Fotos y Documentos. Verificá también que puedas descargar los adjuntos.
4. Para probar un error recuperable, bloqueá temporalmente las solicitudes a `*/document-uploads/*/complete` en la pestaña Red de las herramientas del navegador. Subí un archivo de prueba nuevo, quitá el bloqueo y pulsá **Reintentar archivos fallidos**. Comprobá que aparezca una sola vez. Para probar también el caso ambiguo, en una prueba automatizada dejá que el servidor procese `/complete` con 200 y descartá **sólo su respuesta**: el reintento debe consultar la sesión y leer el documento existente, sin iniciar otra carga.
5. Cuando estén los originales de Damián, probá primero uno de los que falla solo, y después el lote en su orden original e invertido, en ambas solapas y en carpetas de test separadas. Si vuelve a fallar, anotá el nombre, tamaño, MIME, posición y la etapa y referencia que muestra la pantalla. No compartas tokens de autenticación.

## Resultados con la API HTTP real de test

| Archivo o control | Inicio `POST /document-uploads` | `POST /chunks/{i}` | `POST /complete` | Vínculo y lectura |
| --- | --- | --- | --- | --- |
| JPEG `.JPG` y `.jpeg`, `image/jpeg`, 13.533–143.383 bytes | 200 | 200, una parte | 200 | Listado por módulo y descarga 200 |
| Mismo JPEG de 13.533 bytes, con nombre de 259 caracteres | 500 antes del cambio del cliente: `nombre_archivo` admite 255 caracteres | No llegó | No llegó | Sin vínculo |
| Mismo JPEG con `application/octet-stream` | 200 | 200 | 200 | Queda vinculado, pero antes se clasificaba como documento en Tramitación |
| `informe final.pdf`, `application/pdf`, 12.364.435 bytes | 200 | 200, tres partes | 200 | Listado y descarga 200 |
| Control con una relación `CASO` que apunta a otra carpeta | 200 | 200 | 409: «La entidad CASO debe coincidir con caseId» | Sin vínculo |

El nombre largo falló solo y en las posiciones 3 y 7 de los lotes original e invertido, en ambos módulos. Los nueve JPEG con nombres normales pasaron en los dos órdenes. Después del ajuste, en Chrome contra la misma API se verificaron las nueve fotos, incluido el nombre largo normalizado y un JPEG de MIME genérico, y un PDF por módulo al reabrir la carpeta. También se perdió deliberadamente la respuesta de una finalización exitosa y se simuló un 503 al consultar esa sesión por primera vez: el reintento siguiente recuperó el mismo documento, sin otro inicio de carga ni vínculos duplicados.
