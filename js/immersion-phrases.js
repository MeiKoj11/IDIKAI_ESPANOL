/*
  immersion-phrases.js
  --------------------
  The second half of immersion mode. immersion.js translates elements that
  carry a data-immersion-key; this file catches every OTHER piece of the
  app's own English (text scripts write, tooltips, screen-reader labels,
  alert/confirm/prompt messages) by matching the English wording itself, so
  a page can't be left half in English. Spanish only for now.

  To add a phrase: one "English => Spanish" line in PHRASES, or, when it has
  a number or a name in it, one [regex, replacement] line in PATTERNS.

  The learner's own words are never translated:
  - nothing inside OWN_CONTENT is touched;
  - a one-word phrase ("Notes", "Sort") only counts on a control, a label or
    a keyed element, so a vocab word that happens to be "notes" stays put.
*/

(function () {
  const OWN_CONTENT =
    "script, style, textarea, [contenteditable='true'], .own-text, #passage-text-display, .notebook-page-scroll [contenteditable], .word-label, .book-page, .journal-title, .immersion-popup, .word-popup";
  const OWN_NAMES =
    ".wrow, #quiz-theme-checkboxes, .sec-cell h2, .theme-name, .vtree-link, .read-bub h2, .word-list, #word-list, .hub-notes, #active-theme-name, #grammar-theme-heading, #passage-title-heading, option[value]:not([data-immersion-key]):not([value=''])";
  const ONE_WORD_OK = "button, label, legend, summary, th, h1, h2, h3, h4, [data-immersion-key], .app-tab-label, .hub-todo-title, .btn, .tenses-row-label, .tenses-mood-heading, .conjugation-tense-heading, strong, .pill-tag, .eyebrow, .hint, .ui-text, .gtag, .gb";

  const PHRASES = `
Patterns such as acabar de + verb => Patrones como acabar de + verbo
Unknown grammar => Gramática desconocida
Saved for now. Look into it when you're ready. => Guardado por ahora. Investígalo cuando quieras.
Nothing waiting => Nada pendiente
Mixed test => Prueba mixta
When a pattern keeps coming up, look into it, then save it in Sentence structures. Open the acabar de example to see how one can look. You can paste your notes and Idikai sorts them for you. => Cuando un patrón aparezca a menudo, investígalo y guárdalo en Estructuras de frases. Abre el ejemplo de acabar de para ver cómo puede quedar. Puedes pegar tus notas e Idikai las ordena.
Not sure what something is yet? Select it in Reading or Writing and save it to Unknown grammar until you're ready. => ¿Aún no sabes qué es algo? Selecciónalo en Lectura o Escritura y guárdalo en Gramática desconocida hasta que quieras verlo.
Patterns you meet in real Spanish. Save one here, then test yourself. => Patrones que encuentras en español real. Guarda uno aquí y ponte a prueba.
← Back to Grammar => ← Volver a Gramática
← Back to Sentence structures => ← Volver a Estructuras de frases
New structure => Nueva estructura
Edit structure => Editar estructura
Example => Ejemplo
Your structures => Tus estructuras
Your structure => Tu estructura
None yet. Open the example to see how one can look, then make your own. => Todavía no hay ninguna. Abre el ejemplo para ver cómo puede quedar y luego crea la tuya.
Show the hidden example => Mostrar el ejemplo oculto
Hide => Ocultar
Open => Abrir
Practise more => Practicar más
Not tested yet => Sin probar todavía
Structure not found => Estructura no encontrada
It may have been deleted. => Puede que se haya eliminado.
Make my own like this => Crear una como esta
Quick rule => Regla rápida
Put this in Spanish => Poner esto en español
Translating… => Traduciendo…
That didn't work. Try again in a moment. => No ha funcionado. Inténtalo de nuevo en un momento.
Couldn't connect. Check your connection and try again. => No se ha podido conectar. Comprueba la conexión e inténtalo de nuevo.
Delete this structure => Eliminar esta estructura
Delete this pattern and its examples? This can't be undone. => ¿Eliminar este patrón y sus ejemplos? No se puede deshacer.
Delete this example => Eliminar este ejemplo
Delete this example? => ¿Eliminar este ejemplo?
See fewer examples ▴ => Ver menos ejemplos ▴
+ Add pattern => + Añadir patrón
Found another way to use it? Add it here at any time. => ¿Has encontrado otra forma de usarla? Añádela aquí cuando quieras.
Adding the English… => Añadiendo el inglés…
Example in Spanish => Ejemplo en español
Example in English => Ejemplo en inglés
In English (leave empty to have it filled in) => En inglés (déjalo vacío y se rellena solo)
Save example => Guardar ejemplo
Save pattern => Guardar patrón
Pattern => Patrón
Structure => Estructura
What it means => Qué significa
Paste your notes and Idikai sorts them, or fill it in yourself. => Pega tus notas e Idikai las ordena, o rellénalo tú.
Paste your notes => Pega tus notas
Sort my notes => Ordenar mis notas
Sorting… this can take up to a minute. => Ordenando… puede tardar hasta un minuto.
Sorted. Check it, then save. => Listo. Revísalo y guárdalo.
Replace what you've filled in with the sorted notes? => ¿Sustituir lo que has rellenado por las notas ordenadas?
Paste some notes first. => Pega primero unas notas.
Check before saving => Revisar antes de guardar
Quick rule (optional) => Regla rápida (opcional)
In Spanish, for immersion => En español, para la inmersión
Leave these empty and Idikai writes them when you save. => Déjalos vacíos e Idikai los escribe al guardar.
Structure in Spanish => Estructura en español
Meaning in Spanish => Significado en español
Pattern in Spanish => Patrón en español
Quick rule in Spanish => Regla rápida en español
Examples => Ejemplos
Remove pattern => Quitar patrón
Remove this example => Quitar este ejemplo
Give the structure a name. => Ponle un nombre a la estructura.
Every pattern with examples needs a name. => Cada patrón con ejemplos necesita un nombre.
Add at least one pattern. => Añade al menos un patrón.
e.g. acabar de + verb => p. ej. acabar de + verbo
e.g. to have just done something => p. ej. haber hecho algo hace muy poco
e.g. acabo de + infinitive => p. ej. acabo de + infinitivo
e.g. just did => p. ej. hace un momento
You don't need to understand these yet. They're kept here until you do. => Todavía no hace falta que las entiendas. Se quedan aquí hasta entonces.
Add one myself => Añadir una
Words you're not sure about => Palabras que no tienes claras
The sentence you found it in (optional) => La frase donde lo encontraste (opcional)
From Reading => De Lectura
From Writing => De Escritura
Added by you => Añadido por ti
Add to a structure => Añadir a una estructura
Make a new structure => Crear una estructura nueva
Nothing here. Select words in Reading or Writing and save them for later. => No hay nada. Selecciona palabras en Lectura o Escritura y guárdalas para más tarde.
Test yourself => Ponte a prueba
Questions from several structures. Work out which one fits. => Preguntas de varias estructuras. Averigua cuál corresponde.
Set up => Preparación
Which patterns? => ¿Qué patrones?
Which structures? => ¿Qué estructuras?
All of them => Todos
Which words? => ¿Qué palabras?
Basic Spanish => Español básico
My saved words => Mis palabras guardadas
Both => Ambas
How many? => ¿Cuántas?
Patterns you get wrong => Patrones que fallas
Ask these more often => Preguntarlos más a menudo
You haven't saved any words yet, so this uses basic Spanish. => Aún no has guardado palabras, así que se usa español básico.
Choose at least one pattern. => Elige al menos un patrón.
Choose at least one structure. => Elige al menos una estructura.
Writing your questions… => Escribiendo tus preguntas…
This can take up to a minute. => Puede tardar hasta un minuto.
Your Spanish => Tu español
Duplicate tab => Duplicar pestaña
Close tab => Cerrar pestaña
English word => Palabra en inglés
Which language is your word in? => ¿En qué idioma está tu palabra?
In Spanish => En español
How many questions? => ¿Cuántas preguntas?
Questions => Preguntas
Finish and see answers => Terminar y ver las respuestas
You left 1 question blank. Finish anyway? => Has dejado 1 pregunta en blanco. ¿Terminar de todos modos?
Compare each answer with yours, then mark it. => Compara cada respuesta con la tuya y márcala.
You: => Tú:
Answer: => Respuesta:
Left blank => En blanco
I was right => La tenía bien
Another round => Otra ronda
Change setup => Cambiar opciones
Test the ones I missed => Repetir las que fallé
You didn't miss any. => No has fallado ninguna.
Set up another quiz => Preparar otra prueba
Vocab test => Prueba de vocabulario
Type it in French… => Escríbelo en francés…
Type it in Japanese… => Escríbelo en japonés…
The ones you got right are cleared from your saved mistakes. => Las que has acertado se quitan de tus errores guardados.
Marking… => Corrigiendo…
I don't know => No lo sé
Right => Correcto
Nearly => Casi
Not quite => No exactamente
The answer => La respuesta
Pattern: => Patrón:
Mine was right too => La mía también estaba bien
See your score => Ver tu resultado
Test again => Repetir la prueba
Finish => Terminar
To look at again => Para repasar
Save to a structure => Guardar en una estructura
Save to Grammar => Guardar en Gramática
Looking for a matching structure… => Buscando una estructura parecida…
This looks like => Parece ser
Add as a new pattern => Añadir como patrón nuevo
This doesn't match a structure you have yet. => No coincide con ninguna estructura que tengas.
Choose another structure => Elegir otra estructura
Choose a structure => Elegir una estructura
+ New pattern => + Patrón nuevo
New pattern in => Patrón nuevo en
Not sure what it is? => ¿No sabes qué es?
Save to Unknown grammar => Guardar en Gramática desconocida
It's in Unknown grammar for when you're ready. => Está en Gramática desconocida para cuando quieras verlo.
Open Unknown grammar => Abrir Gramática desconocida
Added to => Añadido a
Added a new pattern to => Patrón nuevo añadido a
Open it => Abrir
Start => Empezar
Select the words in your entry first. => Selecciona primero las palabras en tu texto.
Menu => Menú
Immersion => Inmersión
Notifications => Notificaciones
To-do list => Lista de tareas
Language home => Inicio
Close => Cerrar
Folder => Carpeta
Open another section in a new tab => Abrir otra sección en una pestaña nueva
Immersion mode — show menus and the language name in the language you're learning => Modo inmersión: muestra toda la aplicación en el idioma que aprendes
Toggle immersion mode => Activar o desactivar el modo inmersión
Your account => Tu cuenta
Notes => Notas
Write anything here… => Escribe lo que quieras…
New folder name: => Nombre de la carpeta nueva:
Unfiled => Sin archivar
Move to folder => Mover a una carpeta
Delete task => Eliminar tarea
Delete folder => Eliminar carpeta
No tasks yet — add one above. => Todavía no hay tareas. Añade una arriba.
Nothing to show — completed tasks are hidden. => Nada que mostrar: las tareas completadas están ocultas.
You have unsaved changes here. Click OK to save before closing this tab, or Cancel to keep editing. => Tienes cambios sin guardar. Pulsa Aceptar para guardar antes de cerrar esta pestaña, o Cancelar para seguir editando.
Listening isn't built yet — nothing to open there. => La sección de escucha aún no está lista: no hay nada que abrir.
Couldn't load your data => No se han podido cargar tus datos
Spanish => Español
English => Inglés
Japanese => Japonés
French => Francés
Vocab Bank => Banco de vocabulario
Vocab Bank — Themes => Banco de vocabulario
Reading => Lectura
Writing => Escritura
Speaking => Habla
Grammar => Gramática
Listening => Escucha
Main Hub => Centro principal
Class Notebook => Cuaderno de clase
Storage Locker => Taquilla
Your Bubbles => Tus burbujas
Bubbles => Burbujas
Saved Passages => Textos guardados
Mistakes => Errores
Quiz => Prueba
Theme => Tema
Language => Idioma
Add Vocab => Añadir vocabulario
Add Random Vocab => Añadir vocabulario suelto
Grammar folder => Carpeta de gramática
Grammar pattern => Estructura gramatical
New grammar note => Nueva nota de gramática
Edit grammar note => Editar nota de gramática
Writing Entry => Entrada de escritura
Speaking Entry => Entrada de habla
Spanish tenses => Tiempos verbales
Spanish conjugation test => Prueba de conjugación
Spanish sentence conjugation test => Prueba de frases
Untitled entry => Entrada sin título
Untitled passage => Texto sin título
Untitled => Sin título
Untitled PDF => PDF sin título
Edit => Editar
Delete => Eliminar
Rename => Cambiar nombre
Copy => Copiar
Move => Mover
Move/Copy => Mover/Copiar
Move/copy selected to => Mover o copiar lo seleccionado a
Save => Guardar
Saved => Guardado
Saved. => Guardado.
Saving… => Guardando…
Add => Añadir
Cancel => Cancelar
Done => Listo
Sort => Ordenar
More => Más
More options => Más opciones
Undo => Deshacer
Redo => Rehacer
Back => Atrás
← Back => ← Atrás
Next => Siguiente
Next → => Siguiente →
Skip => Saltar
Check => Comprobar
Test => Prueba
Test me => Ponme a prueba
Later => Más tarde
Review => Revisar
Restore => Restaurar
Accept => Aceptar
Ignore => Ignorar
Discard => Descartar
Remove => Quitar
Record => Grabar
Stop => Parar
Flip => Girar
Flashcards => Tarjetas
Title => Título
Text => Texto
Link => Enlace
Document => Documento
Picture => Imagen
All => Todo
Clear => Borrar
Checked => Revisada
Draft => Borrador
Looking up… => Buscando…
Checking… => Comprobando…
Checking... => Comprobando...
Generating… => Generando…
Uploading… => Subiendo…
Extracting... => Extrayendo...
No translation found. => No se ha encontrado traducción.
Correct! => ¡Correcto!
Correct => Correcto
Name for the new theme: => Nombre del tema nuevo:
Name for the new folder: => Nombre de la carpeta nueva:
Name for the merged theme: => Nombre del tema combinado:
Delete this note? This can't be undone. => ¿Eliminar esta nota? No se puede deshacer.
Something went wrong. Please try again. => Algo ha salido mal. Inténtalo de nuevo.
Search themes => Buscar temas
Themes => Temas
Theme folders => Carpetas de temas
Folder path => Ruta de la carpeta
Rename, copy or delete => Cambiar nombre, copiar o eliminar
Folders inside => Carpetas dentro
New sub-folder name => Nombre de la subcarpeta
Create folder => Crear carpeta
Theme to add => Tema que añadir
Add to this folder => Añadir a esta carpeta
Recently removed => Eliminado hace poco
Merged or deleted themes stay here for about 30 days before being purged for good. => Los temas combinados o eliminados se quedan aquí unos 30 días antes de borrarse para siempre.
Nothing removed recently. => No se ha eliminado nada hace poco.
merged away => combinado con otro
Couldn't restore that. => No se ha podido restaurar.
Delete forever => Eliminar para siempre
All themes => Todos los temas
View Vocab => Ver vocabulario
Couldn't add that here. => No se ha podido añadir aquí.
Couldn't copy that. => No se ha podido copiar.
New name for this folder: => Nuevo nombre de la carpeta:
New name for this theme: => Nuevo nombre del tema:
This folder is already empty. => Esta carpeta ya está vacía.
Empty folder => Vaciar carpeta
No themes match that search. => Ningún tema coincide con la búsqueda.
Nothing in this folder yet. => Todavía no hay nada en esta carpeta.
No themes yet — add one above to get started. => Todavía no hay temas. Añade uno arriba para empezar.
No Spanish themes yet — add one above to get started. => Todavía no hay temas de español. Añade uno arriba para empezar.
Couldn't add that to the folder. => No se ha podido añadir a la carpeta.
Both of these are already folders. => Las dos ya son carpetas.
Group folders => Agrupar carpetas
Add to folder => Añadir a la carpeta
What would you like to do with these two? => ¿Qué quieres hacer con estos dos?
Merge into one theme => Combinar en un solo tema
Couldn't merge those. => No se han podido combinar.
Group into a new folder => Agrupar en una carpeta nueva
Type at least one side (English or Spanish). => Escribe al menos un lado (inglés o español).
Couldn't find a translation automatically — type both sides by hand instead. => No se ha encontrado una traducción automática. Escribe los dos lados a mano.
That flashcard already exists in that theme. => Esa tarjeta ya existe en ese tema.
Pick at least one tense and one person. => Elige al menos un tiempo y una persona.
Pick at least one tense. => Elige al menos un tiempo.
Paste a vocab list first. => Pega primero una lista de vocabulario.
Extract flashcards => Extraer tarjetas
Couldn't extract anything from that text. => No se ha podido extraer nada de ese texto.
Didn't find anything that looked like vocabulary in that text. => No se ha encontrado nada que parezca vocabulario en ese texto.
Target language => Idioma que aprendes
No words yet — add one above. => Todavía no hay palabras. Añade una arriba.
already in this theme => ya está en este tema
Select word => Seleccionar palabra
Select at least one word first. => Selecciona primero al menos una palabra.
That flashcard already exists in the destination theme — move canceled. => Esa tarjeta ya existe en el tema de destino. No se ha movido.
That flashcard already exists in the destination theme — copy canceled. => Esa tarjeta ya existe en el tema de destino. No se ha copiado.
Couldn't move that word. => No se ha podido mover esa palabra.
Couldn't copy that word. => No se ha podido copiar esa palabra.
Example sentence => Frase de ejemplo
example sentence (optional) => frase de ejemplo (opcional)
Both English and the target-language word are required. => Hacen falta la palabra en inglés y en español.
Another flashcard with those exact values already exists in this theme. => Ya existe otra tarjeta igual en este tema.
Add a theme with some words first. => Añade primero un tema con palabras.
No words to quiz on — pick at least one theme with words, or add some words first. => No hay palabras para practicar. Elige al menos un tema con palabras o añade algunas primero.
Not quite — and the grammar-check server isn't reachable for a second opinion (is it running?). => No del todo. Tampoco se ha podido pedir una segunda opinión al corrector.
Marked correct (overridden). => Marcada como correcta.
Regular => Regular
Irregular => Irregular
e.g. to speak => p. ej. to speak
e.g. hablar, or a conjugated form like hablo => p. ej. hablar, o una forma conjugada como hablo
e.g. a sentence showing how this word is used => p. ej. una frase que muestre cómo se usa la palabra
Or drag a screenshot, photo, PDF or text file onto the box. => O arrastra al recuadro una captura, foto, PDF o archivo de texto.
Couldn't read that file. => No se ha podido leer ese archivo.
Not a verb => No es un verbo
No thanks => No, gracias
Choose individual verbs => Elegir verbos concretos
No verbs selected. Tick a source and a type. => No hay verbos seleccionados. Marca un origen y un tipo.
No saved verbs yet. Verbs you save in Vocab or Reading will show up here. => Todavía no hay verbos guardados. Los que guardes en Vocabulario o Lectura aparecerán aquí.
Verbs from => Verbos de
Most commonly used verbs => Verbos más usados
My saved verbs => Mis verbos guardados
Type => Tipo
Select all => Seleccionar todo
Verbs => Verbos
Commands => Órdenes
Past => Pasado
Present => Presente
Future => Futuro
Conditional => Condicional
Indicative => Indicativo
Subjunctive => Subjuntivo
Imperative => Imperativo
Preterite => Pretérito
Imperfect => Imperfecto
Pluperfect => Pluscuamperfecto
Present perfect => Pretérito perfecto
Future perfect => Futuro perfecto
Conditional perfect => Condicional perfecto
Present subjunctive => Presente de subjuntivo
Imperfect subjunctive => Imperfecto de subjuntivo
Future subjunctive => Futuro de subjuntivo
Present perfect subjunctive => Pretérito perfecto de subjuntivo
Pluperfect subjunctive => Pluscuamperfecto de subjuntivo
Affirmative => Afirmativo
Negative => Negativo
Affirmative command => Imperativo afirmativo
Negative command => Imperativo negativo
← Change setup => ← Cambiar opciones
← Back to Spanish tenses => ← Volver a los tiempos verbales
English → Spanish => Inglés → español
Spanish → English => Español → inglés
Conjugation test => Prueba de conjugación
Sentence test => Prueba de frases
🎲 Random test (every verb, every tense) => 🎲 Prueba al azar (todos los verbos y tiempos)
— or design your own — => — o diseña la tuya —
Direction => Dirección
Direction: => Dirección:
Mixed => Mixto
Show infinitive => Mostrar infinitivo
Show answer => Mostrar respuesta
Couldn't build a question from this selection — try picking more verbs/persons/tenses. => No se ha podido crear una pregunta con esta selección. Prueba con más verbos, personas o tiempos.
Couldn't build any questions from this selection — try ticking more verbs or tenses. => No se han podido crear preguntas con esta selección. Marca más verbos o tiempos.
Type it in English… => Escríbelo en inglés…
Type it in Spanish… => Escríbelo en español…
Retest your mistakes => Repasa tus errores
Your saved tests => Tus pruebas guardadas
Save this test => Guardar esta prueba
Got it right => La he acertado
Got it wrong => La he fallado
✓ I got it right => ✓ La he acertado
✗ I got it wrong => ✗ La he fallado
Got it => La sabía
Missed it => La he fallado
You've gone through all your saved mistakes! Any you got right are cleared from this list. => ¡Has repasado todos tus errores guardados! Los que has acertado se quitan de la lista.
What went wrong, in your own words… => Qué ha fallado, con tus palabras…
Save to Mistakes => Guardar en Errores
Remove flag => Quitar marca
Conjugation error => Error de conjugación
Save to Retest quiz => Guardar para repasar
+ Add vocab => + Añadir vocabulario
Add a word => Añadir una palabra
Save word => Guardar palabra
Full-sentence translation practice. You write out all your answers first, then mark them yourself against the accurate translation — the AI writes the questions and the answer key, but doesn't grade you. => Práctica de traducción de frases completas. Primero escribes todas las respuestas y después las corriges tú con la traducción exacta: la IA escribe las preguntas y las soluciones, pero no te pone nota.
Number of questions => Número de preguntas
Start retest => Empezar repaso
Loading your test — writing your practice sentences now. The accurate answer key keeps preparing in the background while you work. => Preparando la prueba: se están escribiendo tus frases. Las soluciones se siguen preparando mientras trabajas.
Click any word in a sentence to look it up. => Pulsa cualquier palabra de una frase para buscarla.
Submit answers => Entregar respuestas
Translate to Spanish: => Traduce al español:
Correct form in Spanish => Forma correcta en español
Type your Spanish translation… => Escribe tu traducción al español…
Your answer: => Tu respuesta:
Your answer => Tu respuesta
Accurate translation: => Traducción exacta:
Accurate answer => Respuesta exacta
Click the specific word(s) that were wrong, above, to flag and save a note. => Pulsa arriba las palabras que estaban mal para marcarlas y guardar una nota.
(no answer) => (sin respuesta)
Mark each answer below ↓ => Corrige cada respuesta abajo ↓
Finishing up your answer key… => Terminando las soluciones…
Couldn't finish preparing the answer key — your answers are saved, try submitting again. => No se han podido terminar las soluciones. Tus respuestas están guardadas: vuelve a entregarlas.
Fill in both the correct form and its translation. => Rellena la forma correcta y su traducción.
Fill in both English and Spanish. => Rellena el inglés y el español.
Delete this saved test? This can't be undone. => ¿Eliminar esta prueba guardada? No se puede deshacer.
✓ Correct => ✓ Correcta
✗ Wrong => ✗ Incorrecta
— Not marked => — Sin corregir
Spanish sentence or phrase => Frase o expresión en español
Sentence structures => Estructuras de frases
Tenses and verb conjugations => Tiempos y conjugaciones
Folder not found => Carpeta no encontrada
No examples yet. => Todavía no hay ejemplos.
No notes with this tag. => No hay notas con esta etiqueta.
No notes in this folder yet. => Todavía no hay notas en esta carpeta.
Delete note => Eliminar nota
Edit note => Editar nota
Edit personal note => Editar nota personal
+ Personal note => + Nota personal
No single clear grammar point identified. => No se ha identificado un punto gramatical claro.
No single clear grammar point found yet. => Todavía no se ha encontrado un punto gramatical claro.
Test me on this => Ponme a prueba con esto
Open full note => Abrir la nota completa
Couldn't generate any practice right now — try again in a moment. => No se ha podido generar práctica ahora. Inténtalo en un momento.
Generating practice… => Generando práctica…
Generating more practice… => Generando más práctica…
Try again => Intentar de nuevo
Write your own attempt here… => Escribe aquí tu intento…
Close practice => Cerrar práctica
No verbs available to practice with right now. => Ahora no hay verbos para practicar.
Your answer in English… => Tu respuesta en inglés…
A question or note about this grammar point (why this form, when to use it, etc.) => Una pregunta o nota sobre este punto (por qué esta forma, cuándo se usa, etc.)
Or capture a single sentence instead → => O guarda solo una frase →
← Or build a structure card instead => ← O crea una ficha de estructura
Identifying the grammar point… => Identificando el punto gramatical…
Use this => Usar esto
Re-check => Volver a comprobar
Save changes => Guardar cambios
Save note => Guardar nota
← Back to folder => ← Volver a la carpeta
when it's someone else's want, not mine => cuando es el deseo de otra persona, no el mío
+ Add example => + Añadir ejemplo
Spanish example => Ejemplo en español
Remove variant => Quitar variante
Translation => Traducción
✓ Looks good => ✓ Está bien
Type or paste a sentence first. => Escribe o pega primero una frase.
Give this pattern a name first. => Ponle primero un nombre a esta estructura.
Add a sentence or phrase first. => Añade primero una frase o expresión.
Couldn't look this up automatically — you can still save your own notes. => No se ha podido buscar automáticamente. Puedes guardar tus propias notas igualmente.
Couldn't look this up automatically — you can still save it and write your own notes. => No se ha podido buscar automáticamente. Puedes guardarlo y escribir tus propias notas.
Passage => Texto
Close panel => Cerrar panel
Save infinitive => Guardar infinitivo
Click any word to look it up. Drag to select a phrase or sentence to save a grammar note. => Pulsa cualquier palabra para buscarla. Arrastra para seleccionar una frase y guardar una nota de gramática.
Passage not found. => Texto no encontrado.
Give the passage a title and paste some text. => Ponle un título al texto y pega el contenido.
Local text reader didn't load (check your internet connection). => No se ha cargado el lector de texto (comprueba tu conexión).
That doesn't look like an image — drop or choose a screenshot instead. => Eso no parece una imagen. Suelta o elige una captura de pantalla.
Reading text locally… => Leyendo el texto…
Couldn't find any readable text locally — you can try Claude's more accurate reader instead. => No se ha encontrado texto legible. Puedes probar el lector más preciso de Claude.
Text read locally — check it over before saving. => Texto leído. Revísalo antes de guardar.
This screenshot looks a bit tricky to read, so the text above is a best-effort local guess — want a more accurate pass? => Esta captura es difícil de leer, así que el texto es aproximado. ¿Quieres una lectura más precisa?
Asking Claude to read the image (more accurate, small API cost)… => Pidiendo a Claude que lea la imagen (más preciso, con un pequeño coste)…
Text filled in below using Claude's reader — check it over before saving. => Texto rellenado con el lector de Claude. Revísalo antes de guardar.
No translation found — you can still add it manually from Vocab Bank. => No se ha encontrado traducción. Puedes añadirla a mano desde el Banco de vocabulario.
Couldn't generate examples — try again. => No se han podido generar ejemplos. Inténtalo de nuevo.
No lookup found — check the server is running. => No se ha encontrado nada. Comprueba tu conexión.
Vocab => Vocabulario
Vocab notes => Notas de vocabulario
Grammar notes => Notas de gramática
Word => Palabra
No vocab saved from this passage yet. => Todavía no hay vocabulario guardado de este texto.
No notes saved from this passage yet. => Todavía no hay notas guardadas de este texto.
Remove from vocab => Quitar del vocabulario
Couldn't find that word in the current passage text. => No se ha encontrado esa palabra en el texto.
Linked: => Enlazado:
Remove link => Quitar enlace
+ Link => + Enlace
Short => Corto
Medium => Medio
Long => Largo
Select any part of your saved entry above, then click "Underline" to toggle underline on it — pure formatting, it doesn't affect Vocab check or Grammar check. => Selecciona cualquier parte de tu entrada guardada y pulsa «Subrayar» para poner o quitar el subrayado. Es solo formato: no afecta a las revisiones.
Underline => Subrayar
Show corrections => Mostrar correcciones
Hide corrections => Ocultar correcciones
No unknown words in this entry yet. => Todavía no hay palabras desconocidas en esta entrada.
No unknown words yet — bracket one like <word> in your writing. => Todavía no hay palabras desconocidas. Pon una entre <corchetes> al escribir.
Open a passage to reference => Abrir un texto de consulta
Open a passage or Writing entry to read => Abrir un texto o una entrada para leer
Unsaved changes… => Cambios sin guardar…
All changes saved => Todos los cambios guardados
Add to Vocab => Añadir al vocabulario
Add to Grammar => Añadir a gramática
Click to insert (Shift-click for a capital) => Pulsa para insertar (con Mayús, en mayúscula)
Shift-click for capitals => Mayús + clic para mayúsculas
Target-language word => Palabra en español
Not sure about this one — double-check it. => No es seguro: compruébalo.
Vocab check this entry first — Grammar check can't run while <word> placeholders are still in the text. => Revisa primero el vocabulario: la gramática no se puede revisar mientras haya <palabras> pendientes en el texto.
Checking grammar — this is a thorough process and might take a couple of minutes! => Revisando la gramática. Es un proceso minucioso y puede tardar un par de minutos.
No grammar issues found — looks good! => No se han encontrado errores de gramática. ¡Muy bien!
Original => Original
Corrected => Corregido
(flagged, no text yet) => (marcado, aún sin texto)
Flagged to look at later — no note written yet. => Marcado para más tarde. Todavía sin nota.
What was the mistake, and why? (optional) => ¿Cuál era el error y por qué? (opcional)
Flag to look at later => Marcar para más tarde
Write both the English and the corrected sentence before saving — or just flag it to look at later. => Escribe la frase en inglés y la corregida antes de guardar, o márcala para más tarde.
+ Create new folder… => + Crear carpeta nueva…
No writing yet — click Edit to add some. => Todavía no hay texto. Pulsa Editar para escribir.
Flagged grammar points => Puntos gramaticales marcados
Mistakes you flagged to look at later — for independent research, outside this app. => Errores que has marcado para más tarde, para investigarlos por tu cuenta.
No flagged grammar points yet — tick "flag to look at later" when saving a mistake from a Grammar check. => Todavía no hay puntos marcados. Marca «para más tarde» al guardar un error de una revisión de gramática.
No mistakes saved yet — save one from a Grammar check on a Writing entry. => Todavía no hay errores guardados. Guarda uno desde la revisión de gramática de una entrada.
No saved mistakes with both an English and target-language sentence yet — add some from a Grammar check first. => Todavía no hay errores con la frase en los dos idiomas. Añade alguno desde una revisión de gramática.
← Back to Writing => ← Volver a Escritura
Grammar-check fixes you've saved from your entries — the English prompt alongside the corrected sentence, one per row. => Correcciones que has guardado de tus entradas: el inglés junto a la frase corregida, una por fila.
(no translation saved) => (sin traducción guardada)
(nothing recorded yet) => (nada todavía)
No passage open — click + to add one, or link one above. => No hay ningún texto abierto. Pulsa + para añadir uno, o enlázalo arriba.
Nothing saved in the Storage Locker yet. => Todavía no hay nada en la taquilla.
Linked passage => Texto enlazado
No entries yet — write your first one above. => Todavía no hay entradas. Escribe la primera.
No Spanish entries yet — write your first one above. => Todavía no hay entradas en español. Escribe la primera.
Show collections => Ver colecciones
Show entries => Ver entradas
Make a book => Hacer un libro
Tick the entries to include. The book gets copies, so your entries stay here. => Marca las entradas que quieras incluir. El libro guarda copias, así que tus entradas se quedan aquí.
Book title, e.g. Mi diario => Título del libro, p. ej. Mi diario
Book title => Título del libro
Create book => Crear libro
Delete book => Eliminar libro
Rename this book: => Nuevo nombre del libro:
Delete this book? Your original entries are not affected. => ¿Eliminar este libro? Tus entradas originales no cambian.
No books yet. Use "Make a book" to bind some entries together. => Todavía no hay libros. Usa «Hacer un libro» para reunir varias entradas.
Give the entry a title. => Ponle un título a la entrada.
This browser doesn't support recording audio. => Este navegador no permite grabar audio.
Couldn't access the microphone — check your browser's permission for this page. => No se ha podido usar el micrófono. Comprueba los permisos del navegador.
Recorded, but couldn't save it locally — try recording again. => Se ha grabado, pero no se ha podido guardar. Vuelve a grabar.
Delete this recording? You can record a new one any time. => ¿Eliminar esta grabación? Puedes grabar otra cuando quieras.
Delete this entry and its recording? This can't be undone. => ¿Eliminar esta entrada y su grabación? No se puede deshacer.
Nothing open to read — click + to add a passage or a Writing entry, or link a passage above. => No hay nada abierto para leer. Pulsa + para añadir un texto o una entrada, o enlaza un texto arriba.
Nothing left to open — save a passage or a Writing entry in this language first, or everything is already open. => No queda nada por abrir. Guarda primero un texto o una entrada, o ya está todo abierto.
No Reading passages available to open in this language. => No hay textos de lectura para abrir en este idioma.
No Writing entries available to open in this language. => No hay entradas de escritura para abrir en este idioma.
File (PDF, Word or picture, up to 25 MB) => Archivo (PDF, Word o imagen, hasta 25 MB)
Title (optional: uses the file name) => Título (opcional: usa el nombre del archivo)
Only PDF, Word and picture files can be uploaded. => Solo se pueden subir archivos PDF, Word e imágenes.
That file is larger than the 25 MB limit. => Ese archivo supera el límite de 25 MB.
Upload failed. => No se ha podido subir.
Delete this item? => ¿Eliminar este elemento?
Couldn't delete that file. Please try again. => No se ha podido eliminar ese archivo. Inténtalo de nuevo.
Rename: => Nuevo nombre:
No links saved yet. => Todavía no hay enlaces guardados.
No documents saved yet. => Todavía no hay documentos guardados.
Attach file => Adjuntar archivo
Write a note… => Escribe una nota…
Delete bubble => Eliminar burbuja
Formatting => Formato
Smaller text => Texto más pequeño
Text size => Tamaño del texto
Larger text => Texto más grande
Bold => Negrita
Highlight => Resaltar
Highlight colour => Color de resaltado
Place a link: click here, then click where you want it in the text => Poner un enlace: pulsa aquí y después en el texto
Place a link => Poner un enlace
Insert a picture where your cursor is => Insertar una imagen donde está el cursor
Add a checklist (press Enter for the next item, Enter on an empty one to stop) => Añadir una lista (Intro para el siguiente punto, Intro en uno vacío para terminar)
Checklist => Lista
Add a two-column vocab table (Tab moves between boxes and adds rows) => Añadir una tabla de vocabulario de dos columnas (Tab cambia de casilla y añade filas)
Vocab table => Tabla de vocabulario
Open a textbook beside your notes => Abrir un libro de texto junto a tus notas
Textbook => Libro de texto
Bookmark this page => Marcar esta página
Bookmark => Marcador
Go to a page, search, and your bookmarks => Ir a una página, buscar y ver tus marcadores
Pages => Páginas
Zoom the notebook out => Alejar el cuaderno
Zoom the notebook in => Acercar el cuaderno
Notebook zoom => Zoom del cuaderno
Print or save pages as a PDF => Imprimir o guardar páginas en PDF
Print or save as PDF => Imprimir o guardar en PDF
Print => Imprimir
Full screen: just the notebook => Pantalla completa: solo el cuaderno
Full screen => Pantalla completa
Exit full screen (Esc) => Salir de pantalla completa (Esc)
Exit => Salir
Add date => Añadir fecha
Change the date => Cambiar la fecha
Change the date for this page => Cambiar la fecha de esta página
Drag to resize. Double-click to reset. => Arrastra para cambiar el tamaño. Doble clic para restablecer.
Drag to resize => Arrastra para cambiar el tamaño
Resize: drag left or right, or use the arrow keys. Double-click to reset. => Cambiar tamaño: arrastra a los lados o usa las flechas. Doble clic para restablecer.
From your Storage Locker => De tu taquilla
Change book => Cambiar de libro
Close textbook panel => Cerrar el panel del libro
Previous textbook page => Página anterior del libro
Next textbook page => Página siguiente del libro
Go to page => Ir a la página
Go => Ir
of – => de –
Match the page numbers to the ones printed in the book => Ajustar los números a los impresos en el libro
Fix page => Ajustar página
Zoom out => Alejar
Zoom in => Acercar
Fit width => Ajustar al ancho
Fit page => Ajustar a la página
Zoom with Ctrl/⌘ + scroll or a trackpad pinch. Drag to move around. => Zoom con Ctrl/⌘ + desplazamiento o pellizcando. Arrastra para moverte.
Please choose an image file (PNG, JPG, GIF or WebP). => Elige un archivo de imagen (PNG, JPG, GIF o WebP).
That picture is larger than the 25 MB limit. => Esa imagen supera el límite de 25 MB.
Couldn't upload that picture — please try again. => No se ha podido subir esa imagen. Inténtalo de nuevo.
Uploading picture… => Subiendo imagen…
English word / meaning: => Palabra o significado en inglés:
Word in the target language: => Palabra en español:
Saved to Vocab Bank — From Class Notebook. => Guardado en el Banco de vocabulario: From Class Notebook.
Grammar point (short title): => Punto gramatical (título corto):
Explanation: => Explicación:
Saved to Grammar — From Class Notebook. => Guardado en Gramática: From Class Notebook.
Go to link => Ir al enlace
Edit link => Editar enlace
Delete link => Eliminar enlace
Edit link — where should it go? => Editar enlace: ¿adónde lleva?
Add a link — where should it go? => Añadir un enlace: ¿adónde lleva?
Pick a section to link to. => Elige una sección para enlazar.
Which language? => ¿Qué idioma?
Nothing in here yet. => Todavía no hay nada aquí.
Name this link => Ponle nombre al enlace
Link name => Nombre del enlace
Save link => Guardar enlace
Margin note: click to change => Nota al margen: pulsa para cambiarla
Margin note, up to 4 characters => Nota al margen, hasta 4 caracteres
Bookmark name: => Nombre del marcador:
Rename this bookmark, or clear the name to remove it: => Cambia el nombre del marcador, o bórralo para quitarlo:
No pages contain that. => Ninguna página contiene eso.
Search every page… => Buscar en todas las páginas…
Search every page => Buscar en todas las páginas
Contents (your bookmarks) => Índice (tus marcadores)
No bookmarks yet. Use the Bookmark button on a page to add one. => Todavía no hay marcadores. Usa el botón Marcador en una página para añadir uno.
In the print window, choose "Save as PDF" to keep a copy. => En la ventana de impresión, elige «Guardar como PDF» para tener una copia.
to => a
All pages => Todas las páginas
Open a textbook => Abrir un libro de texto
PDFs from your Storage Locker. It opens beside your notes. => Los PDF de tu taquilla. Se abre junto a tus notas.
No PDFs in your Storage Locker yet. Upload one there first, then come back. => Todavía no hay PDF en tu taquilla. Sube uno allí y vuelve.
Not opened yet => Sin abrir todavía
Last used => Último usado
Open Storage Locker => Abrir la taquilla
What page number is printed on the page you're looking at? => ¿Qué número está impreso en la página que estás viendo?
That textbook is no longer in your Storage Locker => Ese libro ya no está en tu taquilla
That textbook isn't in your Storage Locker any more. => Ese libro ya no está en tu taquilla.
Open a book to link a page => Abre un libro para enlazar una página
More tools => Más herramientas
Fewer tools => Menos herramientas
Notebook => Cuaderno
Put a link in your Class Notebook => Pon un enlace en tu cuaderno de clase
Add link => Añadir enlace
New page => Página nueva
Write something first, then add it to your notebook. => Escribe algo primero y luego añádelo a tu cuaderno.
+ New vocab theme => + Nuevo tema de vocabulario
+ New reading passage => + Nuevo texto de lectura
+ New writing entry => + Nueva entrada de escritura
+ New speaking entry => + Nueva entrada de habla
New vocab theme => Nuevo tema de vocabulario
New reading passage => Nuevo texto de lectura
New writing entry => Nueva entrada de escritura
New speaking entry => Nueva entrada de habla
+ New… => + Nuevo…
Name => Nombre
Create link => Crear enlace
Create and open => Crear y abrir
Paste or type the text here => Pega o escribe el texto aquí
Save text => Guardar texto
Your phone => Tu móvil
A phone key lets the widgets on your phone add words and show the ones to practise. It can't open anything else in your account. => Una clave del móvil permite que los widgets de tu teléfono añadan palabras y muestren las que tienes que practicar. No puede abrir nada más de tu cuenta.
Your phone key => Tu clave del móvil
Copy it now: it's only shown once. Don't share it with anyone. => Cópiala ahora: solo se muestra una vez. No la compartas con nadie.
Make a phone key => Crear una clave del móvil
Make a new one => Crear una nueva
Turn it off => Desactivarla
A phone key is on. => Hay una clave del móvil activa.
No phone key yet. => Todavía no hay clave del móvil.
Copied. => Copiada.
Press and hold the key to copy it. => Mantén pulsada la clave para copiarla.
Make a new phone key? The old one will stop working. => ¿Crear una clave nueva? La anterior dejará de funcionar.
Turn off the phone key? Your phone's widgets will stop working. => ¿Desactivar la clave del móvil? Los widgets de tu teléfono dejarán de funcionar.
You have 1 new word => Tienes 1 palabra nueva
Notifications: you have new words => Notificaciones: tienes palabras nuevas
Look it up => Buscar
Spanish word => Palabra en español
Save in => Guardar en
Your word => Tu palabra
Look up the other one => Buscar la otra
Your last change isn't saved yet. Keep this page open: it will keep trying. => Tu último cambio aún no se ha guardado. No cierres esta página: seguirá intentándolo.
Try now => Probar ahora
Everything is saved now. => Ya está todo guardado.
You've been logged out, so your last change isn't saved. Keep this page open and log in again in a new tab. => Se ha cerrado tu sesión y tu último cambio no se ha guardado. No cierres esta página e inicia sesión en otra pestaña.
Someone else is logged in now, so your last change can't be saved here. Copy anything you need, then reload the page. => Ahora hay otra persona conectada, así que tu último cambio no se puede guardar aquí. Copia lo que necesites y recarga la página.
You've used all your AI for this month. It starts again on the 1st. Everything else still works. => Has usado toda tu IA de este mes. Vuelve a empezar el día 1. Todo lo demás sigue funcionando.
You've used all your AI for this month. It starts again on the 1st. => Has usado toda tu IA de este mes. Vuelve a empezar el día 1.
Meaning in English => Significado en inglés
In Spanish => En español
Check it, then save. => Compruébalo y guarda.
No meaning found. Write it yourself. => No se ha encontrado el significado. Escríbelo tú.
Couldn't save. Check your connection and try again. => No se ha podido guardar. Comprueba tu conexión e inténtalo de nuevo.
Missed before => Fallada antes
Nearly learnt => Casi aprendida
Spanish sentence test => Prueba de frases
Past perfect => Pluscuamperfecto
Imperfect (-ra) => Imperfecto (-ra)
Imperfect (-se) => Imperfecto (-se)
No highlight => Sin resaltado
No link => Sin enlace
no file attached => sin archivo adjunto
file attached => archivo adjunto
Write your notes here… => Escribe aquí tus notas…
Log in => Entrar
Logging in… => Entrando…
Log in to your account => Entra en tu cuenta
Email => Correo electrónico
Password => Contraseña
Show password => Mostrar contraseña
Got an invite code? => ¿Tienes un código de invitación?
Create your account => Crea tu cuenta
Forgot your password? => ¿Has olvidado la contraseña?
Use a reset code => Usa un código para cambiarla
Create your account with the invite code you were given. You can then log in on any device. => Crea tu cuenta con el código de invitación que te han dado. Después podrás entrar desde cualquier dispositivo.
Create account => Crear cuenta
Choose a password (at least 8 characters) => Elige una contraseña (al menos 8 caracteres)
Invite code => Código de invitación
Password (at least 8 characters) => Contraseña (al menos 8 caracteres)
Already have an account? => ¿Ya tienes cuenta?
Reset your password => Cambia tu contraseña
Reset code => Código de cambio
Ask whoever invited you for a reset code. It works once and lasts 7 days. => Pide un código a quien te invitó. Sirve una sola vez y dura 7 días.
Set new password => Guardar contraseña nueva
Back to log in => Volver a la entrada
Could not log in. => No se ha podido entrar.
Could not reach the server. Check your connection and try again. => No se ha podido conectar. Comprueba tu conexión e inténtalo de nuevo.
Enter your invite code. => Escribe tu código de invitación.
Missing email or password. => Falta el correo o la contraseña.
No such account. => Esa cuenta no existe.
Password must be at least 8 characters. => La contraseña debe tener al menos 8 caracteres.
That email already has an account. => Ese correo ya tiene una cuenta.
Too many tries. Wait 15 minutes and try again. => Demasiados intentos. Espera 15 minutos e inténtalo de nuevo.
Your current password isn't right. => Tu contraseña actual no es correcta.
Incorrect email or password. => El correo o la contraseña no son correctos.
Welcome back => Te damos la bienvenida
Choose your language => Elige tu idioma
Back to welcome => Volver a la portada
About us => Sobre nosotros
About Us — Idikai => Sobre nosotros
Est. 2026 => Desde 2026
Click here to start => Pulsa aquí para empezar
"The limits of my language mean the limits of my world" => «Los límites de mi lenguaje son los límites de mi mundo»
language => lengua
understanding => comprensión
(Spanish) => (español)
(Japanese) => (japonés)
This is merely an organization app and not there to give you "text-books" like teachings and exercises. This is meant for personal use and to create an organized space to aid your learning. You are in charge of your own curiosity of the language and immersion. This is not aimed for beginner learners but for those who aim to immerse themself in their target language as much as possible. => Esto es solo una aplicación para organizarte, no un libro de texto con lecciones y ejercicios. Es para uso personal, un espacio ordenado que te ayude a aprender. Tu curiosidad por el idioma y tu inmersión dependen de ti. No está pensada para principiantes, sino para quienes quieren sumergirse todo lo posible en el idioma que aprenden.
Journaling in your target language is an extremely important and overlooked practice which can accelerate your speaking ability. It's all about repetition and getting your brain used to the flow of the language so that eventually words and grammar simply become muscle memory. => Escribir un diario en el idioma que aprendes es una práctica muy importante y poco valorada que puede acelerar tu capacidad de hablar. Todo consiste en repetir y acostumbrar al cerebro al ritmo del idioma, hasta que las palabras y la gramática salgan solas.
Simple quick learning is also available when you can only spare a bit of time - these include flashcards, small translation tests and other short practice related to vocab and grammar points saved and created by you in order to keep your brain sharp in your TL. => También hay práctica rápida para cuando tengas poco tiempo: tarjetas, pequeñas pruebas de traducción y otros ejercicios cortos con el vocabulario y la gramática que tú guardas y creas, para mantener el idioma fresco.
Spanish verb data: forms from => Datos de los verbos: formas de
(MIT), checked against => (MIT), comprobadas con
(CC BY-SA 3.0); common verbs ranked using => (CC BY-SA 3.0); verbos comunes ordenados con
Logged in as => Sesión iniciada como
Change your password => Cambia tu contraseña
Current password => Contraseña actual
New password (at least 8 characters) => Contraseña nueva (al menos 8 caracteres)
Type it again => Escríbela otra vez
Show passwords => Mostrar contraseñas
Change password => Cambiar contraseña
← Back to Idikai => ← Volver a Idikai
One moment… => Un momento…
Password changed. Use the new one next time you log in. => Contraseña cambiada. Usa la nueva la próxima vez que entres.
The two new passwords don't match. => Las dos contraseñas nuevas no coinciden.
Could not reach the server. Check your connection. => No se ha podido conectar. Comprueba tu conexión.
`;

  const SECTIONS = { Reading: "Lectura", Writing: "Escritura", Speaking: "Habla", Grammar: "Gramática", "Main Hub": "Centro principal", "Class Notebook": "Cuaderno de clase", "Storage Locker": "Taquilla", Bubbles: "Burbujas", "Saved Passages": "Textos guardados" };
  const DAYS = { Monday: "lunes", Tuesday: "martes", Wednesday: "miércoles", Thursday: "jueves", Friday: "viernes", Saturday: "sábado", Sunday: "domingo" };
  const MONTHS = { January: "enero", February: "febrero", March: "marzo", April: "abril", May: "mayo", June: "junio", July: "julio", August: "agosto", September: "septiembre", October: "octubre", November: "noviembre", December: "diciembre" };
  const MONTH = Object.keys(MONTHS).join("|");
  const DATE = new RegExp(`^(?:(${Object.keys(DAYS).join("|")}),? )?(\\d{1,2}) (${MONTH})(?: (\\d{4}))?$`);
  // "1 word" / "3 words" and friends: [English singular, one, many].
  const COUNTS = [
    ["word", "palabra", "palabras"], ["theme", "tema", "temas"], ["note", "nota", "notas"], ["section", "sección", "secciones"],
    ["item inside", "elemento dentro", "elementos dentro", "items inside"], ["character", "carácter", "caracteres"],
    ["word to look up", "palabra por buscar", "palabras por buscar", "words to look up"],
    ["point saved from your writing", "punto guardado de tus textos", "puntos guardados de tus textos", "points saved from your writing"],
    ["entry", "entrada", "entradas", "entries"], ["entry ticked", "entrada marcada", "entradas marcadas", "entries ticked"],
    ["question", "pregunta", "preguntas"], ["sentence", "frase", "frases"], ["verb", "verbo", "verbos"], ["form", "forma", "formas"],
    ["day left", "día restante", "días restantes", "days left"], ["logged mistake", "error registrado", "errores registrados"],
    ["TEXT", "texto", "textos", "TEXTS"], ["ITEM", "elemento", "elementos", "ITEMS"], ["bubble", "burbuja", "burbujas"],
    ["saved word", "palabra guardada", "palabras guardadas"],
    ["saved mistake to retest.", "error guardado para repasar.", "errores guardados para repasar.", "saved mistakes to retest."],
    ["unknown word in this entry.", "palabra desconocida en esta entrada.", "palabras desconocidas en esta entrada.", "unknown words in this entry."],
  ];
  const countMap = {};
  COUNTS.forEach(([one, es1, esN, many]) => {
    countMap[one] = [es1, esN];
    countMap[many || `${one}s`] = [es1, esN];
  });

  const PATTERNS = [
    [/^(\d+) structures?, (\d+) examples?$/, (m) => `${m[1]} ${m[1] === "1" ? "estructura" : "estructuras"}, ${m[2]} ${m[2] === "1" ? "ejemplo" : "ejemplos"}`],
    [/^(\d+) patterns?, (\d+) examples?$/, (m) => `${m[1]} ${m[1] === "1" ? "patrón" : "patrones"}, ${m[2]} ${m[2] === "1" ? "ejemplo" : "ejemplos"}`],
    [/^(\d+) examples?$/, (m) => `${m[1]} ${m[1] === "1" ? "ejemplo" : "ejemplos"}`],
    [/^See (\d+) more examples? ▾$/, (m) => `Ver ${m[1]} ${m[1] === "1" ? "ejemplo" : "ejemplos"} más ▾`],
    [/^(\d+) to look into$/, "$1 por investigar"],
    [/^Last test (\d+)\/(\d+)$/, "Última prueba: $1/$2"],
    [/^\+ Add pattern (\d+)$/, "+ Añadir patrón $1"],
    [/^Pattern (\d+)$/, "Patrón $1"],
    [/^Delete pattern (\d+)$/, "Eliminar el patrón $1"],
    [/^Add to pattern (\d+)$/, "Añadir al patrón $1"],
    [/^Question (\d+) of (\d+)$/, "Pregunta $1 de $2"],
    [/^(\d+) out of (\d+)$/, "$1 de $2"],
    [/^You left (\d+) questions blank\. Finish anyway\?$/, "Has dejado $1 preguntas en blanco. ¿Terminar de todos modos?"],
    [/^(\d+)% read$/, "$1 % leído"],
    [/^(\d+) (?:found|selected)$/, "$1 seleccionadas"],
    [/^Undo \((\d+)\)$/, "Deshacer ($1)"],
    [/^Page (\d+)$/, "Página $1"],
    [/^Question (\d+)$/, "Pregunta $1"],
    [/^(Question|Sentence) (\d+) of (\d+)$/, (m) => `${m[1] === "Question" ? "Pregunta" : "Frase"} ${m[2]} de ${m[3]}`],
    [/^of (\d+)$/, "de $1"],
    [/^Score: (.+)$/, "Puntuación: $1"],
    [/^(\d+) \/ (\d+) correct$/, "$1 / $2 correctas"],
    [/^(\d+) \/ (\d+) self-marked correct$/, "$1 / $2 marcadas como correctas"],
    [/^Verbs selected: (\d+)$/, "Verbos seleccionados: $1"],
    [/^Unfiled \((\d+)\)$/, "Sin archivar ($1)"],
    [/^(.+) \(Spanish\)$/, "$1 (español)"],
    // "Medium · 174 words · Cuentos · 28 Dec 26": the app's own label first.
    [/^(Short|Medium|Long|Document|Link) · .+$/, (m) => m[0].split(" · ").map((x) => translate(x) || x).join(" · ")],
    [/^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) (\d{2,4})$/, (m) => `${m[1]} ${{ Jan: "ene", Apr: "abr", Aug: "ago", Dec: "dic" }[m[2]] || m[2].slice(0, 3).toLowerCase()} ${m[3]}`],
    [/^in (.+?) · (.+)$/, (m) => `en ${m[1]} · ${translate(m[2]) || m[2]}`],
    [/^Linked: (.+)$/, "Enlazado: $1"],
    [/^From: (.+)$/, "De: $1"],
    [/^Folder: (.+)$/, "Carpeta: $1"],
    [/^e\.g\. (.+)$/, "p. ej. $1"],
    [/^Model answer: (.+)$/, "Respuesta modelo: $1"],
    [/^Not quite — (.+)$/, "No del todo: $1"],
    [/^dictionary form: (.+)$/, "infinitivo: $1"],
    [/^Recognized as: (.+)$/, "Reconocido como: $1"],
    [/^✓ Saved as: (.+)$/, "✓ Guardado como: $1"],
    [/^✓ Added to — (.+)$/, "✓ Añadido a: $1"],
    [/^Suggested structure: (.+)$/, "Estructura sugerida: $1"],
    [/^Suggested: (.+)$/, "Sugerencia: $1"],
    [/^From grammar check: (.+)$/, "De la revisión de gramática: $1"],
    [/^Recognized as (.+) — generate a few pairs and practice recalling one side from the other\.$/, "Reconocido como $1. Genera algunos pares y practica recordando uno a partir del otro."],
    [/^Recognized pattern: (.+) — suggested a matching folder below so you can practice this later\.$/, "Estructura reconocida: $1. Abajo se sugiere una carpeta para practicarla más tarde."],
    [/^\+ Create "(.+)" folder…$/, "+ Crear la carpeta «$1»…"],
    [/^Found (\d+) sentences? to fix — click "Show corrections" to see (?:them|it)\.$/, "Frases por corregir: $1. Pulsa «Mostrar correcciones» para verlas."],
    [/^Grammar check failed: (.+)$/, "La revisión de gramática ha fallado: $1"],
    [/^Couldn't generate (?:your test|practice)[: (]+(.+?)\)?\.?$/, "No se ha podido generar: $1"],
    [/^Couldn't upload: (.+)$/, "No se ha podido subir: $1"],
    [/^Uploading "(.+)"…$/, "Subiendo «$1»…"],
    [/^Reading (.+) \((\d+) of (\d+)\)\.\.\.$/, "Leyendo $1 ($2 de $3)..."],
    [/^Added text from (\d+) file\(s\) — check it, then click "Extract flashcards"\.$/, "Texto añadido de $1 archivo(s). Revísalo y pulsa «Extraer tarjetas»."],
    [/^Saved (\d+) words?\.(.*)$/, (m) => `Guardadas: ${m[1]}.${m[2].replace(/(\d+) skipped as duplicate\./, "$1 repetidas.").replace(/(\d+) left unchecked \(missing a side\)\./, "$1 incompletas.")}`],
    [/^(Moved|Copied) (\d+) words? to "(.+?)"\.(.*)$/, (m) => `${m[1] === "Moved" ? "Movidas" : "Copiadas"} a «${m[3]}»: ${m[2]}.${m[4].replace(/(\d+) (?:left behind|skipped) \(already in ".+"\)\./, "Ya estaban allí: $1.")}`],
    [/^Copied to "(.+)"\.$/, "Copiado a «$1»."],
    [/^Open page (\d+)$/, "Abrir la página $1"],
    [/^Added to page (\d+)\.$/, "Añadido a la página $1."],
    [/^Already on page (\d+)\.$/, "Ya está en la página $1."],
    [/^You have (\d+) new words$/, "Tienes $1 palabras nuevas"],
    [/^Saved: (.+)$/, "Guardado: $1"],
    [/^Already saved: (.+)$/, "Ya estaba guardada: $1"],
    [/^(.+) — added\.$/, "$1: añadida."],
    [/^(.+) — already in your deck\.$/, "$1: ya la tienes."],
    [/^(.+) \(already in that theme\)\.$/, "$1 (ya está en ese tema)."],
    [/^You were on p\. (.+)$/, "Ibas por la p. $1"],
    [/^Book p\. (.+)$/, "Libro p. $1"],
    [/^Links to: (.+)$/, "Lleva a: $1"],
    [/^Link here — (.+)$/, "Enlazar aquí: $1"],
    [/^Link to this folder — (.+)$/, "Enlazar a esta carpeta: $1"],
    [/^“(.+)” is from the verb (.+)\. It's remembered for your verb tests\.$/, "«$1» es del verbo $2. Se recordará para tus pruebas de verbos."],
    [/^(\d+) saved words? might be a verb\. Check now\?$/, "Palabras guardadas que podrían ser verbos: $1. ¿Comprobar ahora?"],
    [/^Yes, (.+)$/, "Sí, $1"],
    [/^Save (\S+) as its own card$/, "Guardar $1 como tarjeta propia"],
    [/^Save infinitive: (.+)$/, "Guardar infinitivo: $1"],
    [/^Conjugate "(.+?)" \((.+?)\) — (.+), (.+)$/, (m) => `Conjuga «${m[1]}» (${m[2]}): ${translate(m[3]) || m[3]}, ${m[4]}`],
    [/^(.+) · drag by the top edge$/, (m) => `${translate(m[1]) || m[1]} · arrastra por el borde superior`],
    [/^(Spanish) · (.+)$/, (m) => `Español · ${SECTIONS[m[2]] || translate(m[2]) || m[2]}`],
    [/^Spanish (Reading|Writing|Speaking|Grammar|Main Hub|Class Notebook|Storage Locker|Bubbles|Saved Passages)$/, (m) => SECTIONS[m[1]]],
    [DATE, (m) => `${m[1] ? `${DAYS[m[1]]}, ` : ""}${m[2]} de ${MONTHS[m[3]]}${m[4] ? ` de ${m[4]}` : ""}`],
    [new RegExp(`^(\\d{1,2} (?:${MONTH})(?: \\d{4})?) – (\\d{1,2} (?:${MONTH})(?: \\d{4})?)$`), (m) => `${translate(m[1])} – ${translate(m[2])}`],
    [/^(\d+) (\D+)$/, (m) => (countMap[m[2]] ? `${m[1]} ${countMap[m[2]][Number(m[1]) === 1 ? 0 : 1]}` : null)],
    [/^(\d+ \D+?)(, | · )(\d+ \D+)$/, (m) => {
      const a = translate(m[1]);
      const b = translate(m[3]);
      return a && b ? a + m[2] + b : null;
    }],
  ];
  // Only in tooltips, screen-reader labels and pop-up messages: in ordinary
  // text these could match a sentence the learner wrote.
  const LABEL_PATTERNS = [
    [/^Close (.+) tab$/, "Cerrar la pestaña $1"],
    [/^Edit (.+)$/, "Editar $1"],
    [/^Show inside (.+)$/, "Mostrar el contenido de $1"],
    [/^Options for (.+)$/, "Opciones de $1"],
    [/^Open (.+)$/, "Abrir $1"],
    [/^English (?:for|meaning of) (.+)$/, "Significado en inglés de $1"],
    [/^Delete folder "(.+)"\? Its tasks will move to Unfiled\.$/, "¿Eliminar la carpeta «$1»? Sus tareas pasarán a Sin archivar."],
    [/^Delete folder (.+)$/, "Eliminar la carpeta $1"],
    [/^Delete "(.+)"\? This will also delete all (\d+) notes? saved in it\. This can't be undone\.$/, "¿Eliminar «$1»? También se eliminarán sus notas ($2). No se puede deshacer."],
    [/^Delete "(.+)"\? This can't be undone\.$/, "¿Eliminar «$1»? No se puede deshacer."],
    [/^Permanently delete "(.+)"\? This can't be undone\.$/, "¿Eliminar «$1» para siempre? No se puede deshacer."],
    [/^Delete ([^?]+)$/, "Eliminar $1"],
    [/^Remove this word: (.+)\?$/, "¿Quitar esta palabra: $1?"],
    [/^Remove "(.+?)"\?(.*) It stays in "Recently removed" for about 30 days before being purged for good\.$/, (m) =>
      `¿Quitar «${m[1]}»?${m[2]
        .replace("This will also remove", "También se quitarán")
        .replace(/(\d+) words?/, (x, n) => `${n} ${n === "1" ? "palabra" : "palabras"}`)
        .replace(/(\d+) sub-folders? \(and everything inside them\)/, "$1 subcarpeta(s) con todo su contenido")
        .replace(" and ", " y ")} Se queda en «Eliminado hace poco» unos 30 días antes de borrarse para siempre.`],
    [/^Move everything inside "(.+)" out to its parent\?$/, "¿Sacar todo lo que hay dentro de «$1» a la carpeta superior?"],
    [/^Remove the bookmark on page (\d+)\?$/, "¿Quitar el marcador de la página $1?"],
    [/^Bookmark: (.+)\. Click to rename or remove\.$/, "Marcador: $1. Pulsa para cambiarlo o quitarlo."],
    [/^Bookmark: (.+)$/, "Marcador: $1"],
    [/^Notebook page (\d+) is linked to book p\. (\S+) \(click to remove\)$/, "La página $1 del cuaderno está enlazada con la p. $2 del libro (pulsa para quitar)"],
    [/^Link notebook page (\d+) to book p\. (\S+)$/, "Enlazar la página $1 del cuaderno con la p. $2 del libro"],
  ];

  const norm = (s) => s.replace(/\s+/g, " ").trim().replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
  const phrases = new Map();
  PHRASES.split("\n").forEach((line) => {
    const at = line.indexOf(" => ");
    if (at > 0) phrases.set(norm(line.slice(0, at)).toLowerCase(), line.slice(at + 4).trim());
  });

  function runPatterns(list, text) {
    for (const [re, to] of list) {
      const m = text.match(re);
      if (!m) continue;
      const out = typeof to === "function" ? to(m) : text.replace(re, to);
      if (out) return out;
    }
    return null;
  }

  // The Spanish for one of the app's own strings, or null.
  function translate(text, isLabel) {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 700) return null;
    return phrases.get(norm(clean).toLowerCase()) || runPatterns(PATTERNS, clean) || (isLabel ? runPatterns(LABEL_PATTERNS, clean) : null);
  }

  const isOn = () => document.body && document.body.dataset.immersionLang === "es";
  const ATTRS = ["placeholder", "title", "aria-label", "data-placeholder"];
  // What was changed, so turning immersion off puts the English back.
  let changed = [];

  function translateText(node) {
    const el = node.parentElement;
    if (!el || !/[A-Za-z]/.test(node.data) || el.closest(OWN_CONTENT)) return;
    const clean = norm(node.data);
    if (!/\s|:$/.test(clean) && (!el.closest(ONE_WORD_OK) || el.closest(OWN_NAMES))) return;
    const es = translate(node.data);
    if (!es || es === clean) return;
    const en = node.data;
    node.data = en.match(/^\s*/)[0] + es + en.match(/\s*$/)[0];
    changed.push({ node, en, es: node.data });
    // immersion.js restores a keyed element from this when it switches off.
    if (el.dataset.immersionOriginal !== undefined && el.childNodes.length === 1) el.dataset.immersionOriginal = en;
  }

  function translateAttrs(el) {
    ATTRS.forEach((attr) => {
      const en = el.getAttribute && el.getAttribute(attr);
      if (!en || (attr !== "data-placeholder" && el.closest("[contenteditable='true']"))) return;
      const es = translate(en, true);
      if (!es || es === en) return;
      el.setAttribute(attr, es);
      changed.push({ node: el, attr, en, es });
    });
  }

  function walk(root) {
    if (root.nodeType === 3) return translateText(root);
    if (root.nodeType !== 1) return;
    translateAttrs(root);
    root.querySelectorAll("[placeholder], [title], [aria-label], [data-placeholder]").forEach(translateAttrs);
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const all = [];
    while (texts.nextNode()) all.push(texts.currentNode);
    all.forEach(translateText);
  }

  function restore() {
    changed.forEach(({ node, attr, en, es }) => {
      if (attr) {
        if (node.getAttribute(attr) === es) node.setAttribute(attr, en);
      } else if (node.data === es) node.data = en;
    });
    changed = [];
  }

  let observer = null;
  // Called by applyImmersion() (immersion.js) whenever the switch changes.
  window.applyImmersionPhrases = function () {
    if (!isOn()) {
      if (observer) observer.disconnect();
      observer = null;
      restore();
      return;
    }
    walk(document.body);
    if (observer) return;
    observer = new MutationObserver((mutations) => {
      if (!isOn()) return;
      if (changed.length > 3000) changed = changed.filter((c) => c.node.isConnected);
      mutations.forEach((m) => {
        if (m.type === "childList") m.addedNodes.forEach(walk);
        else if (m.type === "attributes") translateAttrs(m.target);
        else translateText(m.target);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  };

  // Pop-up messages.
  ["alert", "confirm", "prompt"].forEach((name) => {
    const original = window[name].bind(window);
    window[name] = (message, ...rest) =>
      original((isOn() && typeof message === "string" && translate(message, true)) || message, ...rest);
  });

  window.immersionTranslate = translate; // for scripts/tests
})();
