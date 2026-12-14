import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx') as typeof import('xlsx');
import {
  inferDateFromFileName,
  tryParseInfodiaExcel,
  tryParseInfodiaPdf,
} from './server/infodiaExcelParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use((_req, res, next) => {
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Security-Policy', 'frame-ancestors *');
  next();
});
app.use(express.json({ limit: '80mb' }));

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const INFODIA_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reportDate: {
      type: Type.STRING,
      description: 'Fecha principal del reporte INFODIA en formato YYYY-MM-DD (ej. 2026-12-13).',
    },
    prevDate: {
      type: Type.STRING,
      description: 'Fecha anterior mostrada en el encabezado en formato YYYY-MM-DD, o cadena vacía.',
    },
    companyName: {
      type: Type.STRING,
      description: 'Nombre de la empresa emisora del reporte (ej. ALIMAR S.A.).',
    },
    summary: {
      type: Type.OBJECT,
      properties: {
        totalIndustrialMes: { type: Type.NUMBER },
        totalArtesanalMes: { type: Type.NUMBER },
        totalGeneralMes: { type: Type.NUMBER },
        avanceCuotaIndustrialPct: { type: Type.NUMBER },
        totalIndustrialAnual: { type: Type.NUMBER },
        totalArtesanalAnual: { type: Type.NUMBER },
        totalGeneralAnual: { type: Type.NUMBER },
        harinaTonMes: { type: Type.NUMBER },
        harinaPctMes: { type: Type.NUMBER },
        harinaTonAno: { type: Type.NUMBER },
        harinaPctAno: { type: Type.NUMBER },
        aceiteTonMes: { type: Type.NUMBER },
        aceitePctMes: { type: Type.NUMBER },
        aceiteTonAno: { type: Type.NUMBER },
        aceitePctAno: { type: Type.NUMBER },
        congeladoMes: { type: Type.NUMBER },
        congeladoAnual: { type: Type.NUMBER },
      },
    },
    capturasMes: {
      type: Type.OBJECT,
      properties: {
        industrialJurel: { type: Type.NUMBER },
        industrialCaballa: { type: Type.NUMBER },
        industrialAsOtros: { type: Type.NUMBER },
        artesanalJibia: { type: Type.NUMBER },
        artesanalJurel: { type: Type.NUMBER },
        artesanalMote: { type: Type.NUMBER },
        artesanalAnchoaSComun: { type: Type.NUMBER },
        artesanalFaunaAcompanante: { type: Type.NUMBER },
      },
    },
    capturasAnuales: {
      type: Type.OBJECT,
      properties: {
        jurel: { type: Type.NUMBER },
        caballa: { type: Type.NUMBER },
        asYOtros: { type: Type.NUMBER },
        totalIndustrial: { type: Type.NUMBER },
        jibiaArtesanal: { type: Type.NUMBER },
        artesanalJurel: { type: Type.NUMBER },
        artesanalAS: { type: Type.NUMBER },
        artesanalMote: { type: Type.NUMBER },
        artesanalFA: { type: Type.NUMBER },
        totalArtesanal: { type: Type.NUMBER },
        totalAnual: { type: Type.NUMBER },
      },
    },
    cuotas: {
      type: Type.OBJECT,
      properties: {
        cuotaJurelLtpAB: { type: Type.NUMBER },
        jurelOropPs: { type: Type.NUMBER },
        totalJurelCuota: { type: Type.NUMBER },
        porPescarJurel: { type: Type.NUMBER },
        cuotaAsVX: { type: Type.NUMBER },
        cuotaAIIIIV: { type: Type.NUMBER },
        porPescarAs: { type: Type.NUMBER },
        cuotaArtesanalRae: { type: Type.NUMBER },
        artesanalCesionIndustrial: { type: Type.NUMBER },
        artesanalCompra: { type: Type.NUMBER },
        totalArtesanalSA: { type: Type.NUMBER },
        porPescarArtesanal: { type: Type.NUMBER },
      },
    },
    pamFleet: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          pam: { type: Type.STRING },
          patron: { type: Type.STRING },
          etd: { type: Type.STRING },
          qth: { type: Type.STRING },
          condicion: { type: Type.STRING },
          jurelMensual: { type: Type.NUMBER },
          cabMensual: { type: Type.NUMBER },
          otrosMensual: { type: Type.NUMBER },
          jurelAnual: { type: Type.NUMBER },
          caballaAnual: { type: Type.NUMBER },
          otrosAnual: { type: Type.NUMBER },
          totalAnual: { type: Type.NUMBER },
          mareasAnuales: { type: Type.INTEGER },
        },
      },
    },
    descargasPam: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          barco: { type: Type.STRING },
          fecha: { type: Type.STRING },
          hora: { type: Type.STRING },
          anunciado: { type: Type.NUMBER },
          capturaTon: { type: Type.NUMBER },
          foodCorp: { type: Type.NUMBER },
          islaQuihua: { type: Type.NUMBER },
          landes: { type: Type.NUMBER },
          congelado: { type: Type.NUMBER },
        },
      },
    },
    artesanalesDiarios: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          fecha: { type: Type.STRING },
          lota: { type: Type.NUMBER },
          sVicente: { type: Type.NUMBER },
          ttp: { type: Type.NUMBER },
          jibia: { type: Type.NUMBER },
          total: { type: Type.NUMBER },
        },
      },
    },
    artesanalesTotales: {
      type: Type.OBJECT,
      properties: {
        mesLota: { type: Type.NUMBER },
        mesSVicente: { type: Type.NUMBER },
        mesTtp: { type: Type.NUMBER },
        mesJibia: { type: Type.NUMBER },
        mesTotal: { type: Type.NUMBER },
        anoLota: { type: Type.NUMBER },
        anoSVicente: { type: Type.NUMBER },
        anoTtp: { type: Type.NUMBER },
        anoJibia: { type: Type.NUMBER },
        anoTotal: { type: Type.NUMBER },
      },
    },
    flotaTerceros: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          empresa: { type: Type.STRING },
          barco: { type: Type.STRING },
          estadoPuerto: { type: Type.STRING },
          citOFecha: { type: Type.STRING },
        },
      },
    },
    resumenAnual: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          mes: { type: Type.STRING },
          mesNumero: { type: Type.INTEGER },
          industrialJurel: { type: Type.NUMBER },
          industrialCaballa: { type: Type.NUMBER },
          industrialCongProcesado: { type: Type.NUMBER },
          otrosFA: { type: Type.NUMBER },
          artesanalJibia: { type: Type.NUMBER },
          artesanalJurel: { type: Type.NUMBER },
          artesanalMote: { type: Type.NUMBER },
          artesanalFA: { type: Type.NUMBER },
          artesanalSA: { type: Type.NUMBER },
        },
      },
    },
  },
};

function safeNum(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/\s+/g, '').replace('%', '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function safeStr(val: unknown, maxLen = 180): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function normalizeReport(raw: Record<string, unknown>, fileName: string, format: 'pdf' | 'excel') {
  let reportDate = safeStr(raw.reportDate, 16);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
    reportDate = inferDateFromFileName(fileName) || new Date().toISOString().slice(0, 10);
  }
  const [yStr, mStr, dStr] = reportDate.split('-');
  const year = Math.min(2100, Math.max(2020, Number(yStr) || 2026));
  const month = Math.min(12, Math.max(1, Number(mStr) || 1));
  const day = Math.min(31, Math.max(1, Number(dStr) || 1));

  const s = (raw.summary as Record<string, unknown>) || {};
  const cm = (raw.capturasMes as Record<string, unknown>) || {};
  const ca = (raw.capturasAnuales as Record<string, unknown>) || {};
  const cu = (raw.cuotas as Record<string, unknown>) || {};
  const at = (raw.artesanalesTotales as Record<string, unknown>) || {};

  const pamFleet = Array.isArray(raw.pamFleet)
    ? raw.pamFleet.slice(0, 30).map((r: Record<string, unknown>) => ({
        pam: safeStr(r?.pam, 60),
        patron: safeStr(r?.patron, 80),
        etd: safeStr(r?.etd, 40),
        qth: safeStr(r?.qth, 60),
        condicion: safeStr(r?.condicion, 200),
        jurelMensual: safeNum(r?.jurelMensual),
        cabMensual: safeNum(r?.cabMensual),
        otrosMensual: safeNum(r?.otrosMensual),
        jurelAnual: safeNum(r?.jurelAnual),
        caballaAnual: safeNum(r?.caballaAnual),
        otrosAnual: safeNum(r?.otrosAnual),
        totalAnual: safeNum(r?.totalAnual),
        mareasAnuales: Math.round(safeNum(r?.mareasAnuales)),
      }))
    : [];

  const descargasPam = Array.isArray(raw.descargasPam)
    ? raw.descargasPam.slice(0, 60).map((r: Record<string, unknown>) => ({
        barco: safeStr(r?.barco, 60),
        fecha: safeStr(r?.fecha, 24),
        hora: safeStr(r?.hora, 16),
        anunciado: safeNum(r?.anunciado),
        capturaTon: safeNum(r?.capturaTon),
        foodCorp: safeNum(r?.foodCorp),
        islaQuihua: safeNum(r?.islaQuihua),
        landes: safeNum(r?.landes),
        congelado: safeNum(r?.congelado),
      }))
    : [];

  const artesanalesDiarios = Array.isArray(raw.artesanalesDiarios)
    ? raw.artesanalesDiarios.slice(0, 35).map((r: Record<string, unknown>) => ({
        fecha: safeStr(r?.fecha, 24),
        lota: safeNum(r?.lota),
        sVicente: safeNum(r?.sVicente),
        ttp: safeNum(r?.ttp),
        jibia: safeNum(r?.jibia),
        total: safeNum(r?.total),
      }))
    : [];

  const flotaTerceros = Array.isArray(raw.flotaTerceros)
    ? raw.flotaTerceros.slice(0, 100).map((r: Record<string, unknown>) => ({
        empresa: safeStr(r?.empresa, 60),
        barco: safeStr(r?.barco, 60),
        estadoPuerto: safeStr(r?.estadoPuerto, 40),
        citOFecha: safeStr(r?.citOFecha, 60),
      }))
    : [];

  const resumenAnual = Array.isArray(raw.resumenAnual)
    ? raw.resumenAnual.slice(0, 15).map((r: Record<string, unknown>, idx: number) => ({
        mes: safeStr(r?.mes, 24),
        mesNumero: Math.min(12, Math.max(1, Math.round(safeNum(r?.mesNumero)) || idx + 1)),
        industrialJurel: safeNum(r?.industrialJurel),
        industrialCaballa: safeNum(r?.industrialCaballa),
        industrialCongProcesado: safeNum(r?.industrialCongProcesado),
        otrosFA: safeNum(r?.otrosFA),
        artesanalJibia: safeNum(r?.artesanalJibia),
        artesanalJurel: safeNum(r?.artesanalJurel),
        artesanalMote: safeNum(r?.artesanalMote),
        artesanalFA: safeNum(r?.artesanalFA),
        artesanalSA: safeNum(r?.artesanalSA),
      }))
    : [];

  return {
    reportId: reportDate,
    reportDate,
    prevDate: safeStr(raw.prevDate, 16),
    year,
    month,
    day,
    sourceFileName: safeStr(fileName, 200) || `INFODIA_${reportDate}`,
    sourceFormat: format,
    companyName: safeStr(raw.companyName, 120) || 'ALIMAR S.A.',
    summary: {
      totalIndustrialMes: safeNum(s.totalIndustrialMes),
      totalArtesanalMes: safeNum(s.totalArtesanalMes),
      totalGeneralMes: safeNum(s.totalGeneralMes),
      avanceCuotaIndustrialPct: safeNum(s.avanceCuotaIndustrialPct),
      totalIndustrialAnual: safeNum(s.totalIndustrialAnual),
      totalArtesanalAnual: safeNum(s.totalArtesanalAnual),
      totalGeneralAnual: safeNum(s.totalGeneralAnual),
      harinaTonMes: safeNum(s.harinaTonMes),
      harinaPctMes: safeNum(s.harinaPctMes),
      harinaTonAno: safeNum(s.harinaTonAno),
      harinaPctAno: safeNum(s.harinaPctAno),
      aceiteTonMes: safeNum(s.aceiteTonMes),
      aceitePctMes: safeNum(s.aceitePctMes),
      aceiteTonAno: safeNum(s.aceiteTonAno),
      aceitePctAno: safeNum(s.aceitePctAno),
      congeladoMes: safeNum(s.congeladoMes),
      congeladoAnual: safeNum(s.congeladoAnual),
    },
    capturasMes: {
      industrialJurel: safeNum(cm.industrialJurel),
      industrialCaballa: safeNum(cm.industrialCaballa),
      industrialAsOtros: safeNum(cm.industrialAsOtros),
      artesanalJibia: safeNum(cm.artesanalJibia),
      artesanalJurel: safeNum(cm.artesanalJurel),
      artesanalMote: safeNum(cm.artesanalMote),
      artesanalAnchoaSComun: safeNum(cm.artesanalAnchoaSComun),
      artesanalFaunaAcompanante: safeNum(cm.artesanalFaunaAcompanante),
    },
    capturasAnuales: {
      jurel: safeNum(ca.jurel),
      caballa: safeNum(ca.caballa),
      asYOtros: safeNum(ca.asYOtros),
      totalIndustrial: safeNum(ca.totalIndustrial),
      jibiaArtesanal: safeNum(ca.jibiaArtesanal),
      artesanalJurel: safeNum(ca.artesanalJurel),
      artesanalAS: safeNum(ca.artesanalAS),
      artesanalMote: safeNum(ca.artesanalMote),
      artesanalFA: safeNum(ca.artesanalFA),
      totalArtesanal: safeNum(ca.totalArtesanal),
      totalAnual: safeNum(ca.totalAnual),
    },
    cuotas: {
      cuotaJurelLtpAB: safeNum(cu.cuotaJurelLtpAB),
      jurelOropPs: safeNum(cu.jurelOropPs),
      totalJurelCuota: safeNum(cu.totalJurelCuota),
      porPescarJurel: safeNum(cu.porPescarJurel),
      cuotaAsVX: safeNum(cu.cuotaAsVX),
      cuotaAIIIIV: safeNum(cu.cuotaAIIIIV),
      porPescarAs: safeNum(cu.porPescarAs),
      cuotaArtesanalRae: safeNum(cu.cuotaArtesanalRae),
      artesanalCesionIndustrial: safeNum(cu.artesanalCesionIndustrial),
      artesanalCompra: safeNum(cu.artesanalCompra),
      totalArtesanalSA: safeNum(cu.totalArtesanalSA),
      porPescarArtesanal: safeNum(cu.porPescarArtesanal),
    },
    pamFleet,
    descargasPam,
    artesanalesDiarios,
    artesanalesTotales: {
      mesLota: safeNum(at.mesLota),
      mesSVicente: safeNum(at.mesSVicente),
      mesTtp: safeNum(at.mesTtp),
      mesJibia: safeNum(at.mesJibia),
      mesTotal: safeNum(at.mesTotal),
      anoLota: safeNum(at.anoLota),
      anoSVicente: safeNum(at.anoSVicente),
      anoTtp: safeNum(at.anoTtp),
      anoJibia: safeNum(at.anoJibia),
      anoTotal: safeNum(at.anoTotal),
    },
    flotaTerceros,
    resumenAnual,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('TIMEOUT')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`TIMEOUT: ${label} excedió ${ms}ms`)), ms);
    promise
      .then((v) => {
        clearTimeout(timer);
        resolve(v);
      })
      .catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
  });
}

async function generateInfodiaWithRetry(
  ai: GoogleGenAI,
  contents: unknown,
  systemInstruction: string
) {
  const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: contents as string,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: INFODIA_RESPONSE_SCHEMA,
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW,
            },
          },
        }),
        22000,
        model
      );
      return response;
    } catch (err) {
      lastError = err;
      if (isTransientError(err) && i < models.length - 1) {
        await sleep(600);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

app.post('/api/extract-infodia', async (req, res) => {
  try {
    const { fileName, mimeType, base64Data } = req.body ?? {};
    if (!fileName || !base64Data) {
      res.status(400).json({ error: 'Se requiere el archivo INFODIA en formato PDF o Excel.' });
      return;
    }

    const lowerName = String(fileName).toLowerCase();
    const isPdf = lowerName.endsWith('.pdf') || String(mimeType).includes('pdf');
    const isExcel =
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.xls') ||
      lowerName.endsWith('.xlsm') ||
      lowerName.endsWith('.csv') ||
      String(mimeType).includes('spreadsheet') ||
      String(mimeType).includes('excel') ||
      String(mimeType).includes('csv');

    if (!isPdf && !isExcel) {
      res.status(400).json({ error: 'Formato no soportado. Sube un archivo PDF (.pdf) o Excel (.xlsx, .xls, .csv).' });
      return;
    }

    const fileBuffer = Buffer.from(String(base64Data), 'base64');

    if (isExcel) {
      try {
        const directParsed = tryParseInfodiaExcel(fileBuffer, String(fileName));
        if (directParsed) {
          const normalized = normalizeReport(directParsed, String(fileName), 'excel');
          res.json({ report: normalized });
          return;
        }
      } catch (excelParseErr) {
        console.warn('Deterministic Excel parser fallback to AI:', excelParseErr);
      }
    } else if (isPdf) {
      try {
        const directPdf = await tryParseInfodiaPdf(fileBuffer, String(fileName));
        if (directPdf) {
          const normalized = normalizeReport(directPdf, String(fileName), 'pdf');
          res.json({ report: normalized });
          return;
        }
      } catch (pdfParseErr) {
        console.warn('Deterministic PDF parser fallback to AI:', pdfParseErr);
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: 'No se pudo interpretar el formato automáticamente y GEMINI_API_KEY no está configurada.',
      });
      return;
    }

    const systemInstruction = `Eres un extractor experto de reportes operativos pesqueros chilenos INFODIA (ALIMAR S.A. / flotas pelágicas 2025, 2026 y posteriores).
REGLAS ESTRICTAS DE PARSEO NUMÉRICO:
1. En Chile los archivos INFODIA usan PUNTO (.) como separador de miles y COMA (,) como separador decimal (ej. "72.897,007" significa 72897.007; "1.610,025" significa 1610.025; "22,7%" significa 22.7; "0,000" significa 0). Convierte TODOS los números a formato numérico estándar JSON (sin separador de miles, con punto decimal).
2. Extrae la fecha principal del reporte en formato YYYY-MM-DD (busca en la cabecera o en el nombre del archivo "${fileName}").
3. Extrae TODAS las secciones si están presentes:
   - Flota PAM propia (VICHUQUEN II, QUERELEMA, DON MANUEL, PANILONCO u otros barcos propios).
   - Capturas del mes (Industrial y Artesanal) y Producción (Harina Ton/%, Aceite Ton/%, Congelado).
   - Capturas anuales y Cuotas asignadas / pesca por capturar + Avance cuota industrial (%).
   - Destino por descarga PAM (barco, fecha, hora, anunciado, captura, Food Corp, Isla Quihua, Landes, Congelado).
   - Acumulado mensual artesanales (tabla diaria 01 al 31 con Lota, S. Vicente, TTP, Jibia, Total, y filas MES y AÑO). Incluye días con datos o todos los días listados (máximo 31).
   - Flota de terceros / empresas externas (Camanchaca, Landes, Blumar, Lota Protein, Orizon, FoodCorp, PacificBlu, etc.) con empresa, barco, estado/puerto y CIT/ETA.
   - Resumen Anual de 12 meses (ENERO a DICIEMBRE) con sus columnas industriales y artesanales.
4. Si una celda está vacía o en blanco, usa 0 para números y "" para texto. Nunca inventes cifras que no figuren en el documento.`;

    let contents: unknown;

    if (isPdf) {
      contents = {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: String(base64Data),
            },
          },
          {
            text: `Extrae completamente todos los datos estructurados de este reporte INFODIA (${fileName}) respetando el formato numérico chileno (punto=miles, coma=decimal).`,
          },
        ],
      };
    } else {
      const workbook = XLSX.read(fileBuffer, { type: 'buffer', cellDates: true });
      const sheetBlocks = workbook.SheetNames.map((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(sheet, { FS: ' | ', blankrows: false });
        return `=== HOJA: ${sheetName} ===\n${csv}`;
      }).join('\n\n');

      contents = `Contenido completo extraído del archivo Excel INFODIA (${fileName}):\n\n${sheetBlocks.slice(0, 140000)}\n\nExtrae todos los datos estructurados del reporte INFODIA en JSON.`;
    }

    const response = await generateInfodiaWithRetry(ai, contents, systemInstruction);
    const jsonText = (response?.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const normalized = normalizeReport(parsed, String(fileName), isPdf ? 'pdf' : 'excel');

    res.json({ report: normalized });
  } catch (error) {
    console.error('Error extracting INFODIA:', error);
    const rawMsg = error instanceof Error ? error.message : 'Error al procesar el archivo INFODIA.';
    const friendlyMsg = isTransientError(error)
      ? 'El servicio de extracción IA está temporalmente saturado. Intenta nuevamente en unos segundos con "Reintentar fallidos".'
      : rawMsg;
    res.status(500).json({ error: friendlyMsg });
  }
});

// Ensure /api/* errors always return JSON instead of HTML
app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : 'Error interno en el servidor API.';
  res.status(500).json({ error: msg });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const code = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          );
          res.type('application/javascript').send(code);
          return;
        }
      } catch {
        // Fallback to Vite middleware
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`INFODIA Analytics server running on http://0.0.0.0:${PORT}`);
  });
  server.setTimeout(120000);
}

startServer();
