const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

exports.createPaymentIntent = async (amount, metadata = {}) => {
  return await stripe.paymentIntents.create({
    amount: Math.round(amount * 100),
    currency: 'eur',
    metadata
  });
};

exports.constructWebhookEvent = (payload, sig) => {
  return stripe.webhooks.constructEvent(payload, sig, process.env.STRIPE_WEBHOOK_SECRET);
};

// Relit un paiement chez Stripe : seule source fiable pour savoir s'il a vraiment abouti
exports.recupererPaiement = async (id) => {
  return await stripe.paymentIntents.retrieve(id);
};
