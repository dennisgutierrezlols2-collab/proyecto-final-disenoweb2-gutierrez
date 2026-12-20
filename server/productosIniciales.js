/**
 * Productos de ejemplo. Se copian a server/datos/inventario.json
 * la primera vez que se enciende el servidor.
 */
const productosIniciales = [
  { nombre: 'Cuaderno espiral 100 hojas cuadriculado', categoria: 'Cuadernos', marca: 'Estrella', precio: 12, stock: 45, stockMinimo: 20, stockObjetivo: 80 },
  { nombre: 'Cuaderno empastado 200 hojas rayado', categoria: 'Cuadernos', marca: 'Estrella', precio: 22, stock: 8, stockMinimo: 15, stockObjetivo: 40 },
  { nombre: 'Cuaderno de dibujo A4 20 hojas', categoria: 'Cuadernos', marca: 'Estrella', precio: 9, stock: 30, stockMinimo: 10, stockObjetivo: 40 },
  { nombre: 'Bolígrafo azul', categoria: 'Escritura', marca: 'Bic', precio: 2.5, stock: 180, stockMinimo: 50, stockObjetivo: 250 },
  { nombre: 'Bolígrafo negro', categoria: 'Escritura', marca: 'Bic', precio: 2.5, stock: 35, stockMinimo: 50, stockObjetivo: 150 },
  { nombre: 'Lápiz negro HB', categoria: 'Escritura', marca: 'Faber-Castell', precio: 1.5, stock: 220, stockMinimo: 60, stockObjetivo: 300 },
  { nombre: 'Corrector líquido', categoria: 'Escritura', marca: 'Liquid Paper', precio: 6, stock: 15, stockMinimo: 10, stockObjetivo: 30 },
  { nombre: 'Resaltador amarillo', categoria: 'Escritura', marca: 'Stabilo', precio: 6, stock: 24, stockMinimo: 20, stockObjetivo: 50 },
  { nombre: 'Borrador blanco', categoria: 'Oficina', marca: 'Pelikan', precio: 1, stock: 0, stockMinimo: 30, stockObjetivo: 100 },
  { nombre: 'Tajador metálico', categoria: 'Oficina', marca: 'Maped', precio: 2, stock: 70, stockMinimo: 25, stockObjetivo: 80 },
  { nombre: 'Pegamento en barra 21 g', categoria: 'Oficina', marca: 'Pritt', precio: 8, stock: 40, stockMinimo: 15, stockObjetivo: 60 },
  { nombre: 'Tijera escolar punta roma', categoria: 'Oficina', marca: 'Maped', precio: 7, stock: 3, stockMinimo: 10, stockObjetivo: 30 },
  { nombre: 'Regla de 30 cm', categoria: 'Oficina', marca: 'Maped', precio: 4, stock: 55, stockMinimo: 20, stockObjetivo: 60 },
  { nombre: 'Resma de papel bond carta 500 hojas', categoria: 'Papel', marca: 'Chamex', precio: 45, stock: 16, stockMinimo: 10, stockObjetivo: 30 },
  { nombre: 'Hojas de colores, paquete de 50', categoria: 'Papel', marca: 'Artesco', precio: 10, stock: 6, stockMinimo: 10, stockObjetivo: 25 },
  { nombre: 'Cartulina blanca', categoria: 'Papel', marca: 'Genérica', precio: 1.5, stock: 120, stockMinimo: 40, stockObjetivo: 150 },
  { nombre: 'Caja de colores de 12', categoria: 'Arte', marca: 'Faber-Castell', precio: 18, stock: 12, stockMinimo: 15, stockObjetivo: 40 },
  { nombre: 'Marcadores de 12 colores', categoria: 'Arte', marca: 'Artesco', precio: 25, stock: 18, stockMinimo: 10, stockObjetivo: 30 },
  { nombre: 'Estuche escolar', categoria: 'Mochilas y estuches', marca: 'Genérica', precio: 20, stock: 9, stockMinimo: 5, stockObjetivo: 20 },
  { nombre: 'Mochila escolar', categoria: 'Mochilas y estuches', marca: 'Totto', precio: 180, stock: 4, stockMinimo: 3, stockObjetivo: 10 },
  { nombre: 'Cuaderno universitario 100 hojas rayado', categoria: 'Cuadernos', marca: 'Estrella', precio: 15, stock: 60, stockMinimo: 20, stockObjetivo: 80 },
  { nombre: 'Cuaderno pequeño 50 hojas cuadriculado', categoria: 'Cuadernos', marca: 'Estrella', precio: 6, stock: 25, stockMinimo: 15, stockObjetivo: 40 },
  { nombre: 'Cuaderno de caligrafía 50 hojas', categoria: 'Cuadernos', marca: 'Estrella', precio: 7, stock: 12, stockMinimo: 10, stockObjetivo: 30 },
]

export { productosIniciales }
