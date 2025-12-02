require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { GoogleAuth } = require('google-auth-library');
const admin = require('firebase-admin');

const app = express();


app.use(
  cors({
    origin: 'http://localhost:4200', 
  })
);


app.use(express.json());


const upload = multer({ storage: multer.memoryStorage() });


const PORT = process.env.PORT || 3000;
const PROJECT_ID = process.env.PROJECT_ID;
const LOCATION = process.env.LOCATION;
const ENDPOINT_ID = process.env.ENDPOINT_ID;
const VERTEX_PROJECT_NUMBER = process.env.VERTEX_PROJECT_NUMBER;

admin.initializeApp({
  projectId: PROJECT_ID,
  // credential: admin.credential.applicationDefault(), // opcional, se infiere igual
});

const db = admin.firestore();
const historyCollection = db.collection('analysisHistory');

const auth = new GoogleAuth({
  scopes: ['https://www.googleapis.com/auth/cloud-platform'],
});


app.get('/', (req, res) => {
  res.send('API Vertex backend funcionando ✅');
});


app.post('/api/predict', upload.single('image'), async (req, res) => {
  try {
    
    if (!req.file) {
      return res.status(400).json({ error: 'No se envió ninguna imagen.' });
    }

    
    const base64Image = req.file.buffer.toString('base64');

    
    const endpointUrl = `https://${LOCATION}-aiplatform.googleapis.com/v1/projects/${VERTEX_PROJECT_NUMBER}/locations/${LOCATION}/endpoints/${ENDPOINT_ID}:predict`;

    const body = {
      instances: [
        {
          content: base64Image,
        },
      ],
      parameters: {
        confidenceThreshold: 0.01,
        maxPredictions: 5
       }
    };

    
    const client = await auth.getClient();
    const response = await client.request({
      url: endpointUrl,
      method: 'POST',
      data: body,
    });

    
    const predictions = response.data.predictions || [];
    const firstPrediction = predictions[0] || null;
    const labels = firstPrediction.displayNames || [];
    const confidences = firstPrediction.confidences || [];
    
    return res.json({
      labels,
      confidences,
      raw: response.data
    });
  } catch (error) {
    console.error('Error en /api/predict:', error.response?.data || error.message || error);

    return res.status(500).json({
      error: 'Error llamando a Vertex AI.',
      details: error.response?.data || error.message,
    });
  }
});

app.post('/api/history', async (req, res) => {
  try {
    const { date, result, confidence } = req.body;

    if (!date || !result || !confidence) {
      return res.status(400).json({
        error: 'Faltan campos obligatorios: date, result, confidence',
      });
    }

    const docData = {
      date,               // "2025-11-25"
      result,             // "Nevus melanocítico (lunar benigno)"
      confidence,         // "92.6%"
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    const docRef = await historyCollection.add(docData);
    const saved = await docRef.get();

    return res.status(201).json({
      id: docRef.id,
      ...saved.data(),
    });
  } catch (error) {
    console.error('Error en POST /api/history:', error);
    return res.status(500).json({
      error: 'Error guardando historial en Firestore.',
      details: error.message,
    });
  }
});

app.get('/api/history', async (req, res) => {
  try {
    const snapshot = await historyCollection
      .orderBy('createdAt', 'desc')
      .get();

    const items = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    return res.json(items);
  } catch (error) {
    console.error('Error en GET /api/history:', error);
    return res.status(500).json({
      error: 'Error leyendo historial desde Firestore.',
      details: error.message,
    });
  }
});

// Lanzar servidor
app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});