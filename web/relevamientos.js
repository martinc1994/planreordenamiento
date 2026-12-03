/* ============================================================================
   RELEVAMIENTOS OPERATIVOS EN TERRITORIO (POR SEGMENTOS)
   Datos reales de circulación (trazo + detención en paradas) y observaciones
   de estado de calzada, infraestructura y congestión.

   Reproducción de videos de segmentos (Cloudflare R2 / CDN público o local):
   - Cada recorrido puede definir `mediaBaseUrl` (ej. bucket público R2) y cada
     segmento puede declarar `media: [{ kind: 'video', name, url, source }]`
     (o `videoUrl`).
   - Adicionalmente, si existen archivos locales en `web/media/<routeKey>/`,
     el servidor los detecta como respaldo.
   ============================================================================ */
window.RELEVAMIENTOS = {
  'F-1': {
    routeKey: 'F-1',
    linea: 'F',
    recorrido: 'Mercofrut-Autopista',
    sector: 6,
    source: 'Relevamiento operativo en territorio (tiempos reales acumulados: circulación + detención en paradas)',
    mediaBaseUrl: 'https://pub-008d2f9cdea9449f885b0389cde56575.r2.dev/LineaE_Mercofrut',
    totalMinValle: 91,
    totalMinPico: 100,
    notes: 'En horario valle la vuelta completa se relevó en 91 min (rango estimado 90–93 min). En horario pico con alta congestión céntrica se proyectan ~100 min.',
    // Segmentos mapeados geográficamente sobre los 26,14 km del trazo LF_SECTOR6 (F-1)
    // Ordenados a lo largo de la geometría (0,00 km -> 26,14 km) conservando el orden y acumulado de la tabla de campo
    segments: [
      {
        id: '1-11',
        tableOrder: 5,
        label: '1 – 11',
        streets: 'Calle de Servicio / P. Palavecino / Moreno (B° Alejandro Heredia)',
        zone: 'Periferia',
        zoneType: 'periferia',
        timeValleMin: 6,
        timePicoMin: 6,
        acumValleMin: 35,
        startKm: 0.00,
        endKm: 3.63,
        severity: 'crit',
        severityLabel: 'Calzada crítica',
        observations: 'Calles sin cordón cuneta ni veredas, basurales a cielo abierto de gran magnitud, baches y pozos con aguas servidas en todos los tramos.',
        mediaHints: ['seg_1_11', '1-11', '1_11'],
        media: [
          {
            kind: 'video',
            name: 'seg_1_11.mp4.mp4',
            url: 'https://pub-008d2f9cdea9449f885b0389cde56575.r2.dev/LineaE_Mercofrut/seg_1_11.mp4.mp4',
            source: 'cloudflare-r2'
          }
        ]
      },
      {
        id: '11-20',
        tableOrder: 6,
        label: '11 – 20',
        streets: 'Moreno / Democracia / Olleros / Mercofrut',
        zone: 'Periferia',
        zoneType: 'periferia',
        timeValleMin: 11,
        timePicoMin: 11,
        acumValleMin: 46,
        startKm: 3.63,
        endKm: 5.57,
        severity: 'warn',
        severityLabel: 'Acceso regulado',
        observations: 'Reingreso al predio del Mercofrut para salir por Autopista, con las mismas observaciones operativas y horarias que en la ida.',
        mediaHints: ['seg_11_20', '11-20', '11_20']
      },
      {
        id: '20-29',
        tableOrder: 7,
        label: '20 – 29',
        streets: 'Av. Circunvalación / Auxiliar / E. Méndez / Av. Roca',
        zone: 'Periferia / transición',
        zoneType: 'transicion',
        timeValleMin: 11,
        timePicoMin: 11,
        acumValleMin: 57,
        startKm: 5.57,
        endKm: 9.01,
        severity: 'crit',
        severityLabel: 'Pavimento roto',
        observations: 'Pavimento roto e intersecciones con aguas servidas sobre calle Eugenio Méndez (puntos 25 a 28).',
        mediaHints: ['seg_20_29', '20-29', '20_29'],
        media: [
          {
            kind: 'video',
            name: 'seg_20_29.mp4',
            url: 'https://pub-008d2f9cdea9449f885b0389cde56575.r2.dev/LineaE_Mercofrut/seg_20_29.mp4',
            source: 'cloudflare-r2'
          }
        ]
      },
      {
        id: '29-36',
        tableOrder: 8,
        label: '29 – 36',
        streets: 'Av. Roca / Entre Ríos / Monteagudo',
        zone: 'Centro',
        zoneType: 'centro',
        timeValleMin: 13,
        timePicoMin: 16,
        acumValleMin: 70,
        startKm: 9.01,
        endKm: 10.85,
        severity: 'warn',
        severityLabel: 'Congestión ingreso',
        observations: 'Congestión vehicular en el ingreso al microcentro e invasión de carriles exclusivos.',
        mediaHints: ['seg_29_36', '29-36', '29_36']
      },
      {
        id: '36-45',
        tableOrder: 9,
        label: '36 – 45',
        streets: 'Córdoba / Santiago / Salta / Jujuy / San Lorenzo / Av. Sáenz Peña',
        zone: 'Centro',
        zoneType: 'centro',
        timeValleMin: 21,
        timePicoMin: 26,
        acumValleMin: 91,
        startKm: 10.85,
        endKm: 14.75,
        severity: 'crit',
        severityLabel: 'Colapso céntrico',
        observations: 'Tramo final sobre dos de las arterias más colapsadas por flujo vehicular. Tiempo elevado para una distancia relativamente corta.',
        mediaHints: ['seg_36_45', '36-45', '36_45'],
        media: [
          {
            kind: 'video',
            name: 'seg_36_45.mp4',
            url: 'https://pub-008d2f9cdea9449f885b0389cde56575.r2.dev/LineaE_Mercofrut/seg_36_45.mp4',
            source: 'cloudflare-r2'
          }
        ]
      },
      {
        id: '45-53',
        tableOrder: 1,
        label: '45 – 53',
        streets: 'Av. Benjamín Araoz / Av. Silvano Bores',
        zone: 'Transición',
        zoneType: 'transicion',
        timeValleMin: 9,
        timePicoMin: 10,
        acumValleMin: 9,
        startKm: 14.75,
        endKm: 17.69,
        severity: 'warn',
        severityLabel: 'Aguas servidas',
        observations: 'Corredor de paradas seguras en los puntos de mayor atracción de usuarios. Tramo 50–53: fuerte presencia de aguas servidas sobre la calzada.',
        mediaHints: ['seg_45_53', '45-53', '45_53']
      },
      {
        id: '53-67',
        tableOrder: 2,
        label: '53 – 67',
        streets: 'Tomás Guido / Berruti / Auxiliar',
        zone: 'Periferia',
        zoneType: 'periferia',
        timeValleMin: 9,
        timePicoMin: 9,
        acumValleMin: 18,
        startKm: 17.69,
        endKm: 20.86,
        severity: 'warn',
        severityLabel: 'Pavimento / Sin refugios',
        observations: 'Pavimento dañado a distintas alturas. Sin refugios ni estructuras de parada desde el punto 59 hasta el 67.',
        mediaHints: ['seg_53_67', '53-67', '53_67']
      },
      {
        id: '67-77',
        tableOrder: 3,
        label: '67 – 77',
        streets: 'Auxiliar / Mercofrut / Olleros / C. 237 SE / Democracia',
        zone: 'Periferia',
        zoneType: 'periferia',
        timeValleMin: 6,
        timePicoMin: 6,
        acumValleMin: 24,
        startKm: 20.86,
        endKm: 23.66,
        severity: 'warn',
        severityLabel: 'Horarios Mercofrut',
        observations: 'Ingreso al predio del Mercofrut (acceso con horarios de apertura y cierre). Traslado no contemplado desde la zona 49–64 hacia el centro.',
        mediaHints: ['seg_67_77', '67-77', '67_77'],
        media: [
          {
            kind: 'video',
            name: 'seg_67_77.mp4',
            url: 'https://pub-008d2f9cdea9449f885b0389cde56575.r2.dev/LineaE_Mercofrut/seg_67_77.mp4',
            source: 'cloudflare-r2'
          }
        ]
      },
      {
        id: '77-1',
        tableOrder: 4,
        label: '77 – 1',
        streets: 'Av. Democracia / Calle de Servicio',
        zone: 'Periferia',
        zoneType: 'periferia',
        timeValleMin: 5,
        timePicoMin: 5,
        acumValleMin: 29,
        startKm: 23.66,
        endKm: 26.14,
        severity: 'ok',
        severityLabel: 'Tramo fluido',
        observations: 'Tramo final de la ida, hacia la cabecera por Autopista.',
        mediaHints: ['seg_77_1', '77-1', '77_1']
      }
    ]
  }
};
