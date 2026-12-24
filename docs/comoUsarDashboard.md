# Cómo usar el panel

## Crear un pack de videos

Un pack crea de 1 a 28 retos de una vez, turna los tipos (mate, brillante, final, ventaja…) y le da a cada uno su fecha y hora.

El recorrido completo es:

```
Pack (etapa 1) → revisar los retos → crear los videos (etapa 2) → ver y aprobar → se publican a su hora
```

### Antes de empezar

- **Mi cuenta**: ElevenLabs conectado (hace falta para crear los videos) y las redes en las que publicas.
- **Ajustes**: las horas de publicación. Cada hora es un hueco al día: con 4 horas, un pack de 28 cubre 7 días.
- **Tipos de reto**: solo aparecen en el pack los que estén activos.

### 1. Configurar el pack

Entra en **Resumen** o **Videos** y pulsa **Crear un pack**.

| Apartado | Qué elegir |
|---|---|
| **Cuántos** | Número de retos, de 1 a 28 |
| **Tipos y orden** | Desmarca los que no quieras y arrastra para ordenarlos. Se turnan de arriba abajo y vuelven a empezar |
| **Reparto en los horarios** | *Normal* sigue ese orden. *Al azar cada día* sortea la hora de los retos de cada día; **Volver a sortear** prueba otra mezcla |
| **Cuándo se publican** | Deja marcada la casilla para usar los próximos huecos libres, o desmárcala para elegir desde qué fecha y hora |
| **Hasta qué etapa** | *Etapa 1* solo define los retos. *Etapa 2* crea también los videos |

**Recomendado: Etapa 1.** No gasta ElevenLabs, y puedes corregir o cambiar los retos antes de pagar la voz. La etapa 2 gasta unos 600 caracteres por video: unos 16 800 en un pack de 28.

Comprueba las fechas en **Así quedará** y pulsa **Definir los N retos**. Los videos ya programados no se mueven.

El avance sale abajo a la derecha; **Detalle** muestra cada paso.

### 2. Revisar los retos

En **Videos → Etapa 1 · sin revisar**, abre cada reto. Mira el tablero, los textos y la portada (**Probar la portada** la enseña con sus textos). Después:

- **Está bien**: **Dar por revisado**. Pasa solo al siguiente.
- **Cambiar algún texto**: edítalo y pulsa **Guardar y dar por revisado**.
- **Cambiar el FEN o las jugadas**: en **Posición y solución**. El tablero se actualiza solo mientras escribes (o con **Actualizar tablero**), sin guardar, y marca en rojo la jugada que no sea legal. Cada jugada tiene **Quitar** y **Quitar esta y las siguientes**; **Deshacer quitar** las recupera.
- **No te gusta la posición**: **Con otro puzzle**. Conserva la fecha.
- **No te gustan los textos**: **Con otros textos**.
- **No lo quieres**: **Desaprobar** (no se publica y su hueco queda libre) o **Borrar**.

### 3. Crear los videos

Vuelve a **Videos** y, en la tarjeta **Etapa 2 · Crear el video**, pulsa **Crear los N videos**. Se crean todos los retos revisados, de uno en uno. Cada uno tarda unos minutos.

Si elegiste *Etapa 2* al crear el pack, los pasos 2 y 3 ya están hechos.

### 4. Ver y aprobar

En **Videos → Etapa 2 · sin revisar**, abre cada video, míralo entero y pulsa **Aprobar para publicar**.

- **Dar por revisado no basta**: en esta etapa, lo que permite publicarlo es **Aprobar**.
- Si cambias algo que sale en el video, pulsa **Guardar y regenerar** y apruébalo cuando termine.

### 5. Comprobar que saldrán

En **Resumen**:

- Arriba debe poner **Publicación activa**. Si está en pausa, no sale nada aunque esté aprobado: pulsa **Activar**.
- **Días de publicación listos** y **Próximos 14 días** muestran lo que está cubierto y los huecos libres.

Desde ahí, cada video aprobado se publica solo a su hora.

> Si en Ajustes desmarcas **Publicar solo lo que yo apruebe**, también saldrán los videos que no hayas aprobado.

### Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| «Falta el banco de puzzles» | En el servidor, dentro de la carpeta del proyecto: `pnpm importar` (una sola vez) |
| Se definieron menos retos de los pedidos | No quedaban puzzles nuevos de algún tipo, o se ocupó un hueco. Mira **Detalle** y crea otro pack con los que faltan |
| «Los huecos libres cambiaron» | Mira las fechas nuevas en **Así quedará** y vuelve a pulsar |
| No deja crear los videos | Conecta ElevenLabs en **Mi cuenta** y comprueba que hay retos revisados |
| Un video sale «Sin regenerar» | Tiene cambios sin aplicar: ábrelo y pulsa **Regenerar** |
| Un video sale «Fuera de hora» | Pasó su hora sin publicarse. **Reprogramar los atrasados** lo lleva a un hueco libre |
| Un video falló al publicarse | Ábrelo, mira el error y pulsa **Reintentar lo que falló** |
