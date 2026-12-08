-- Nouveaux titres des produits (colonne nom).
-- Pourquoi : Google donne plus de poids au titre qu'a la description, et Shopping
-- penalise les titres tout en majuscules. Chaque titre commence par le terme
-- que les clients recherchent, puis precise le format.
-- Sans risque pour les factures : elles utilisent le nom enregistre au moment
-- de la commande (order_items.nom_produit), pas celui-ci.
-- A lancer en local, puis en production :
--   mysql -h tokaido.proxy.rlwy.net -P 53822 -u root -p railway < sql/titres-produits.sql

UPDATE products SET nom = 'Cachet laiton personnalisé — Ø 30 mm, manche bois' WHERE slug = 'sceau-laiton-30mm';
UPDATE products SET nom = 'Cachet laiton personnalisé — Ø 25 mm, manche bois' WHERE slug = 'sceau-laiton-25mm';
UPDATE products SET nom = 'Sceau officiel Marianne en laiton — Ø 30 mm' WHERE slug = 'sceau-marianne-30mm';
UPDATE products SET nom = 'Sceau officiel Marianne en laiton — Ø 25 mm' WHERE slug = 'sceau-marianne-25mm';
UPDATE products SET nom = 'Cachet funéraire en laiton pour scellés — Ø 30 mm' WHERE slug = 'sceau-funeraire-30mm';
UPDATE products SET nom = 'Cachet funéraire en laiton pour scellés — Ø 25 mm' WHERE slug = 'sceau-funeraire-25mm';
UPDATE products SET nom = 'Scellés Flash — pastilles de cire adhésives, tube de 30' WHERE slug = 'scelles-flash-tube';
UPDATE products SET nom = 'Scellés Flash — lot de 5 tubes de 30 pastilles' WHERE slug = 'scelles-flash-5-tubes';
UPDATE products SET nom = 'Pack Scellés Flash — 3 tubes, briquet chalumeau et gaz' WHERE slug = 'pack-scelles-flash-complet';
UPDATE products SET nom = 'Cire à cacheter en bâtons — boîte de 10' WHERE slug = 'batons-cire-cacheter';
UPDATE products SET nom = 'Mallette d''intervention LUX — kit de scellés avec cachet gravé' WHERE slug = 'malette-intervention-lux';
UPDATE products SET nom = 'Mallette d''intervention ECO — kit de scellés avec cachet gravé' WHERE slug = 'malette-intervention-eco';
UPDATE products SET nom = 'Briquet chalumeau rechargeable LUX en métal, en coffret' WHERE slug = 'briquet-chalumeau-metal-lux';
UPDATE products SET nom = 'Briquet chalumeau rechargeable ECO, format poche' WHERE slug = 'briquet-chalumeau-eco';
UPDATE products SET nom = 'Chalumeau Jet à flamme réglable' WHERE slug = 'chalumeau-jet';
UPDATE products SET nom = 'Recharge de gaz butane BELFLAM 120 ml, 5 embouts' WHERE slug = 'belflam-gaz-120ml';

-- Verification : les 16 titres apres mise a jour
SELECT slug, nom FROM products ORDER BY id;
