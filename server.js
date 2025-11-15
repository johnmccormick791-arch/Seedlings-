/*
Server: Node/Express for FNQ Organic
- POST /create-checkout -> validates cart, creates Stripe Checkout session (test mode)
- POST /mock-order -> simulate order (no Stripe)
- POST /webhook -> Stripe webhook to process completed checkout sessions (decrement inventory, send email)
Environment variables required (see .env.example)
*/

const express = require('express');
const app = express();
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY || 'sk_test_replace');
const bodyParser = require('body-parser');
const sgMail = require('@sendgrid/mail');
if(process.env.SENDGRID_API_KEY) sgMail.setApiKey(process.env.SENDGRID_API_KEY);

const PORT = process.env.PORT || 4242;
const STRIPE_PUBLISHABLE = process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_replace';

app.use(express.json());

// In-memory inventory (mirror frontend)
let INVENTORY = {
  seedling_tomato: 50,
  basil_pot: 35,
  lettuce_pack: 20,
  starter_bundle: 12,
  fruit_box: 15
};

const COUPONS = { 'WELCOME5': {type:'percent',value:5,uses:100}, 'FNQ10':{type:'fixed',value:10,uses:20} };
const ALLOWED_POSTCODES = ['4870','4871','4872','4873'];

function computeTotals(cart, couponCode, delivery){
  const PRODUCTS = {
    seedling_tomato: {price:6.5}, basil_pot:{price:8}, lettuce_pack:{price:12}, starter_bundle:{price:49}, fruit_box:{price:28}
  };
  let subtotal=0; cart.forEach(ci=>{ if(!PRODUCTS[ci.id]) throw new Error('Invalid product '+ci.id); subtotal += PRODUCTS[ci.id].price * ci.qty; });
  let discount = 0;
  if(couponCode){ const c = COUPONS[couponCode]; if(c){ if(c.type==='percent') discount = subtotal * (c.value/100); else discount = c.value; } }
  const deliveryFee = delivery ? 8.0 : 0.0;
  const total = Math.max(0, subtotal - discount) + deliveryFee;
  return {subtotal,discount,deliveryFee,total};
}

app.post('/create-checkout', async (req,res)=>{
  try{
    const {cart,customer,coupon,delivery} = req.body;
    if(!cart || !Array.isArray(cart) || cart.length===0) return res.status(400).json({error:'Cart empty'});
    for(const ci of cart){ const inv = INVENTORY[ci.id]; if(inv===undefined) return res.status(400).json({error:'Invalid product in cart'}); if(ci.qty>inv) return res.status(400).json({error:'Not enough inventory for '+ci.id}); }
    if(delivery && customer.postcode && !ALLOWED_POSTCODES.includes(customer.postcode)) return res.status(400).json({error:'Delivery not available to postcode'});
    const totals = computeTotals(cart,coupon,delivery);

    const line_items = cart.map(ci=>{
      const nameMap = {seedling_tomato:'Tomato Seedling',basil_pot:'Basil Pot',lettuce_pack:'Lettuce pack',starter_bundle:'Starter Garden Bundle',fruit_box:'Seasonal Fruit Box'};
      const price = Math.round(((ci.id==='starter_bundle')?49: (ci.id==='fruit_box')?28 : (ci.id==='lettuce_pack')?12 : (ci.id==='basil_pot')?8 : 6.5)*100);
      return { price_data: { currency: 'aud', product_data: { name: nameMap[ci.id] || ci.id }, unit_amount: price }, quantity: ci.qty };
    });
    if(delivery){ line_items.push({ price_data:{currency:'aud',product_data:{name:'Delivery fee'},unit_amount:800 }, quantity:1 }); }

    const session = await stripe.checkout.sessions.create({
      payment_method_types:['card'],
      mode:'payment',
      line_items,
      metadata:{customer_name:customer.name || '', customer_email:customer.email || '', coupon:coupon||'', cart:JSON.stringify(cart)},
      success_url: (process.env.SUCCESS_URL || 'https://example.com/success') + '?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: process.env.CANCEL_URL || 'https://example.com/cancel'
    });

    return res.json({sessionId:session.id, publishableKey:STRIPE_PUBLISHABLE});
  }catch(err){ console.error(err); return res.status(500).json({error:err.message||'server error'}); }
});

app.post('/mock-order', async (req,res)=>{
  try{
    const {cart,customer,coupon,delivery} = req.body;
    const totals = computeTotals(cart,coupon,delivery);
    for(const ci of cart){ INVENTORY[ci.id] -= ci.qty; }
    if(process.env.SENDGRID_API_KEY){
      const msg = { to: customer.email, from: process.env.FROM_EMAIL, subject: 'Your FNQ Organic order', text: `Thanks! Order total $${totals.total.toFixed(2)}` };
      await sgMail.send(msg).catch(e=>console.error('SendGrid send error',e));
    }
    return res.json({ok:true, totals});
  }catch(err){ console.error(err); return res.status(500).json({error:err.message}); }
});

app.post('/webhook', bodyParser.raw({type:'application/json'}), (req,res)=>{
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  let event;
  try{
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  }catch(err){ console.error('Webhook signature error', err.message); return res.status(400).send(`Webhook Error: ${err.message}`); }

  if(event.type === 'checkout.session.completed'){
    const session = event.data.object;
    const cart = JSON.parse(session.metadata.cart || '[]');
    const customer_email = session.metadata.customer_email || session.customer_details?.email;
    const customer_name = session.metadata.customer_name || session.customer_details?.name;
    const coupon = session.metadata.coupon || null;
    for(const ci of cart){ if(INVENTORY[ci.id] !== undefined) INVENTORY[ci.id] = Math.max(0, INVENTORY[ci.id] - ci.qty); }

    if(process.env.SENDGRID_API_KEY){
      const msg = {
        to: customer_email,
        from: process.env.FROM_EMAIL,
        subject: `FNQ Organic order confirmation — ${session.id}`,
        html: `<p>Hi ${customer_name || ''},</p><p>Thanks — we received your order. Order ID: <strong>${session.id}</strong></p><p>Items:</p><ul>${cart.map(i=>`<li>${i.qty} x ${i.id}</li>`).join('')}</ul><p>Total: $${(session.amount_total/100).toFixed(2)}</p><p>Pickup or delivery info will be emailed shortly.</p>`
      };
      sgMail.send(msg).catch(err=>console.error('SendGrid error',err));
    }
  }

  res.json({received:true});
});

app.listen(PORT, ()=>console.log('Server running on',PORT));
