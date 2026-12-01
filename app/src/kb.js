'use strict';
// ===== Base de conocimiento (NTP 900.058:2019, ámbito municipal) =====
const CATEGORIAS = {
  aprovechable:    { nombre: 'Aprovechables',    color: 'verde',  hex: '#2E7D32', ejemplos: 'papel, cartón, plástico, vidrio, metal, textiles y envases tetrapak, siempre limpios y secos' },
  organico:        { nombre: 'Orgánicos',        color: 'marrón', hex: '#6D4C41', ejemplos: 'restos de comida, cáscaras, restos de poda y hojarasca' },
  no_aprovechable: { nombre: 'No aprovechables', color: 'negro',  hex: '#212121', ejemplos: 'papel higiénico, pañales, colillas, papel encerado o metalizado y cerámica' },
  peligroso:       { nombre: 'Peligrosos',       color: 'rojo',   hex: '#C62828', ejemplos: 'pilas, focos y fluorescentes, medicinas vencidas y envases de plaguicidas' },
};
const RESIDUOS = {
  botella_pet:     { nombre: 'Botella PET', cat: 'aprovechable', sin: ['botella pet', 'botella de plastico', 'botella de gaseosa', 'botella de agua', 'pet', 'plastico'],
                     exp: 'Es plástico PET (código 1). Vacíala, quítale la tapa y aplástala; reciclada vuelve como fibra textil o como otra botella.' },
  lata_aluminio:   { nombre: 'Lata de aluminio', cat: 'aprovechable', sin: ['lata', 'aluminio', 'metal', 'chapita'],
                     exp: 'El aluminio se puede reciclar muchas veces sin perder calidad. Enjuágala y aplástala antes de dejarla en el verde.' },
  periodico:       { nombre: 'Periódico', cat: 'aprovechable', sin: ['periodico', 'papel', 'revista', 'cuaderno', 'hoja de papel'],
                     exp: 'El papel se recicla solo si está seco y sin grasa. Un periódico mojado o con comida pierde su valor.' },
  botella_vidrio:  { nombre: 'Botella de vidrio', cat: 'aprovechable', sin: ['vidrio', 'botella de vidrio', 'frasco'],
                     exp: 'El vidrio limpio va al verde. Espejos, focos y vajilla de cerámica no cuentan como vidrio reciclable.' },
  carton:          { nombre: 'Caja de cartón', cat: 'aprovechable', sin: ['carton', 'caja'],
                     exp: 'Desármala para que ocupe menos espacio. Si tiene grasa (caja de pizza), esa parte ya no sirve.' },
  tetrapak:        { nombre: 'Envase tetrapak', cat: 'aprovechable', sin: ['tetrapak', 'tetra pak', 'caja de leche', 'caja de jugo'],
                     exp: 'Es un empaque compuesto (cartón, plástico y aluminio). Enjuágalo y aplánalo.' },
  ropa:            { nombre: 'Ropa o textiles', cat: 'aprovechable', sin: ['ropa', 'textil', 'tela', 'polo'],
                     exp: 'Los textiles en buen estado se donan; los gastados se aprovechan como trapo o relleno.' },
  cascara_platano: { nombre: 'Cáscara de plátano', cat: 'organico', sin: ['cascara', 'platano', 'fruta', 'verdura'],
                     exp: 'Es materia orgánica: en unas semanas se transforma en compost para jardines o chacras.' },
  restos_comida:   { nombre: 'Restos de comida', cat: 'organico', sin: ['comida', 'resto de comida', 'restos', 'arroz', 'sobras'],
                     exp: 'Es el residuo más abundante de una vivienda. Separado del resto sirve para compost y no ensucia lo reciclable.' },
  hojas_poda:      { nombre: 'Hojas y restos de poda', cat: 'organico', sin: ['hojas', 'poda', 'pasto', 'rama', 'hojarasca'],
                     exp: 'Los restos de jardín se compostan con facilidad, sobre todo si se trituran.' },
  pila:            { nombre: 'Pila usada', cat: 'peligroso', sin: ['pila', 'bateria'],
                     exp: 'Contiene metales pesados. Nunca va a la basura común: se entrega en un punto de acopio de residuos peligrosos.' },
  fluorescente:    { nombre: 'Tubo fluorescente', cat: 'peligroso', sin: ['fluorescente', 'foco', 'foco ahorrador', 'lampara', 'luminaria'],
                     exp: 'Tiene mercurio. Si se rompe libera vapor tóxico; por eso va al rojo y a un punto de acopio.' },
  medicinas:       { nombre: 'Medicinas vencidas', cat: 'peligroso', sin: ['medicina', 'medicamento', 'pastilla', 'jarabe', 'vencida'],
                     exp: 'Pueden contaminar el agua y el suelo. Se devuelven en farmacias o puntos de acopio autorizados.' },
  papel_higienico: { nombre: 'Papel higiénico usado', cat: 'no_aprovechable', sin: ['papel higienico', 'servilleta usada', 'toalla higienica'],
                     exp: 'Es un residuo sanitario: no se recicla ni se composta de forma segura. Va al negro.' },
  panal:           { nombre: 'Pañal', cat: 'no_aprovechable', sin: ['panal'],
                     exp: 'Es un residuo sanitario. Va bien cerrado al contenedor negro.' },
  envoltura_snack: { nombre: 'Envoltura metalizada', cat: 'no_aprovechable', sin: ['envoltura', 'snack', 'galleta', 'metalizado', 'chizito'],
                     exp: 'Parece plástico, pero es una lámina metalizada de varias capas que casi no se recicla. Va al negro.' },
  colilla:         { nombre: 'Colilla de cigarro', cat: 'no_aprovechable', sin: ['colilla', 'cigarro', 'pucho'],
                     exp: 'No se recicla y contamina mucho si queda en el suelo. Va apagada al negro.' },
  ceramica:        { nombre: 'Cerámica rota', cat: 'no_aprovechable', sin: ['ceramica', 'plato roto', 'taza rota', 'loza'],
                     exp: 'La cerámica no se funde como el vidrio, por eso no es aprovechable. Envuélvela para que nadie se corte.' },
};
const quitarTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const horaLima = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Lima' }).replace(' ', 'T');
module.exports = { CATEGORIAS, RESIDUOS, quitarTildes, horaLima };
