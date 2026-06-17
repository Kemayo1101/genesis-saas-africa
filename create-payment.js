// Netlify Function : proxy sécurisé vers GeniusPay
// Déployer dans : netlify/functions/create-payment.js
// ⚠️ Les clés API doivent être définies dans Netlify → Site settings → Environment variables
// Ne jamais écrire les clés directement dans ce fichier

const GENIUS_API_URL = 'http://pay.genius.ci/api/v1/merchant/payments';

// Lues uniquement depuis les variables d'environnement Netlify
const GENIUS_PK = process.env.GENIUS_PK;
const GENIUS_SK = process.env.GENIUS_SK;

exports.handler = async (event) => {
  // Vérifie que les variables d'environnement sont bien configurées
  if (!GENIUS_PK || !GENIUS_SK) {
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ error: 'Configuration serveur manquante. Contactez l\'administrateur.' })
    };
  }

  // Autorise seulement les POST
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: corsHeaders(),
      body: JSON.stringify({ error: 'Méthode non autorisée' })
    };
  }

  // Répond aux preflight CORS
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders(), body: '' };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const { amount, description, customer, success_url, error_url, metadata } = body;

    // Validation
    if (!amount || amount < 200) {
      return {
        statusCode: 400,
        headers: corsHeaders(),
        body: JSON.stringify({ error: 'Montant invalide (minimum 200 XOF)' })
      };
    }

    // Payload vers GeniusPay — sans payment_method = page checkout universelle
    const payload = {
      amount,
      currency: 'XOF',
      description: description || 'Paiement GENESIS_SaaS Africa',
      success_url: success_url || 'https://genesis-saas-africa.netlify.app?payment=success&saas=restoflow',
      error_url:   error_url   || 'https://genesis-saas-africa.netlify.app?payment=cancel',
    };

    if (customer?.name)  payload.customer = { ...payload.customer, name:  customer.name  };
    if (customer?.email) payload.customer = { ...payload.customer, email: customer.email };
    if (customer?.phone) payload.customer = { ...payload.customer, phone: customer.phone };
    if (metadata)        payload.metadata = metadata;

    // Appel API GeniusPay
    const gpResponse = await fetch(GENIUS_API_URL, {
      method: 'POST',
      headers: {
        'X-API-Key':    GENIUS_PK,
        'X-API-Secret': GENIUS_SK,
        'Content-Type': 'application/json',
        'Accept':       'application/json'
      },
      body: JSON.stringify(payload)
    });

    const gpData = await gpResponse.json();

    if (!gpResponse.ok || !gpData.success) {
      console.error('GeniusPay error:', gpData);
      return {
        statusCode: gpResponse.status,
        headers: corsHeaders(),
        body: JSON.stringify({
          error: gpData?.message || 'Erreur GeniusPay',
          details: gpData
        })
      };
    }

    // Retourne checkout_url au frontend
    return {
      statusCode: 200,
      headers: corsHeaders(),
      body: JSON.stringify({
        success: true,
        checkout_url: gpData.data?.checkout_url,
        payment_url:  gpData.data?.payment_url,
        reference:    gpData.data?.reference,
        amount:       gpData.data?.amount,
        fees:         gpData.data?.fees
      })
    };

  } catch (err) {
    console.error('Function error:', err);
    return {
      statusCode: 500,
      headers: corsHeaders(),
      body: JSON.stringify({ error: 'Erreur serveur', details: err.message })
    };
  }
};

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };
}
