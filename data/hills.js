/*
 * Destination schema (shared by all data/*.js files)
 *  id, name, state, lat, lng
 *  cat     : any of "hills" | "beach" | "forest" | "plains"
 *  fit     : 0-5 suitability for each travel group
 *  best    : best months to visit (1 = Jan ... 12 = Dec)
 *  days    : [minimum days, ideal days] to spend at the destination itself
 *  budget  : 1 = budget friendly, 2 = moderate, 3 = premium
 *  remote  : extra one-way travel days when arriving by flight/train
 *            (e.g. long road transfer from nearest airport, permits, acclimatisation)
 *  about   : short description
 *  note    : optional practical tip
 *  places  : [name, type, description]
 */
var TP = typeof window !== "undefined" ? window : globalThis;
TP.DESTINATIONS = TP.DESTINATIONS || [];

TP.DESTINATIONS.push(
  {
    id: "ooty", name: "Ooty & Coonoor", state: "Tamil Nadu", lat: 11.41, lng: 76.70,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 3 },
    best: [10, 11, 12, 1, 2, 3, 4, 5, 6], days: [2, 3], budget: 2, remote: 0.5,
    about: "The 'Queen of the Nilgiris' – tea gardens, lakes, misty viewpoints and the UNESCO-listed toy train.",
    note: "December–January nights can drop close to 0°C; carry warm layers.",
    places: [
      ["Government Botanical Garden", "Garden", "55-acre terraced garden from 1848 with a fossilised tree trunk and rare plants."],
      ["Ooty Lake", "Lake", "Boating, horse rides and a mini-train along the lakeside."],
      ["Doddabetta Peak", "Viewpoint", "Highest point of the Nilgiris (2,637 m) with a telescope house."],
      ["Nilgiri Mountain Railway", "Experience", "UNESCO heritage toy train between Mettupalayam, Coonoor and Ooty."],
      ["Pykara Lake & Falls", "Waterfall", "Calm lake with speed-boating and a cascading waterfall nearby."],
      ["Rose Garden", "Garden", "One of India's largest rose gardens with thousands of varieties."],
      ["Sim's Park & Dolphin's Nose, Coonoor", "Viewpoint", "Botanical park and a dramatic viewpoint over Catherine Falls."],
      ["Avalanche Lake", "Lake", "Pristine, less-crowded lake surrounded by shola forest (forest-department trip)."]
    ]
  },
  {
    id: "kodaikanal", name: "Kodaikanal", state: "Tamil Nadu", lat: 10.24, lng: 77.49,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 3 },
    best: [9, 10, 11, 12, 1, 2, 3, 4, 5, 6], days: [2, 3], budget: 2, remote: 0.5,
    about: "The 'Princess of Hill Stations' – a star-shaped lake, pine forests and cliff-side walks in the Palani Hills.",
    places: [
      ["Kodai Lake", "Lake", "Star-shaped lake – go boating or cycle the 5 km lakeside loop."],
      ["Coaker's Walk", "Viewpoint", "1 km paved path along the cliff with valley views."],
      ["Pillar Rocks", "Viewpoint", "Three 120 m granite pillars rising out of the valley."],
      ["Guna Caves (Devil's Kitchen)", "Nature", "Deep caves between boulders, made famous by films."],
      ["Bryant Park", "Garden", "Lakeside botanical park with a large glasshouse."],
      ["Berijam Lake", "Lake", "Quiet forest lake reached with a forest-department permit."],
      ["Silver Cascade Falls", "Waterfall", "180 ft waterfall on the ghat road into town."],
      ["Pine Forest", "Nature", "Tall pine plantations, great for photos and short walks."]
    ]
  },
  {
    id: "munnar", name: "Munnar", state: "Kerala", lat: 10.09, lng: 77.06,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 4 },
    best: [9, 10, 11, 12, 1, 2, 3, 4, 5], days: [2, 3], budget: 2, remote: 0.5,
    about: "Rolling tea estates as far as the eye can see, waterfalls and the rare Nilgiri tahr.",
    note: "Eravikulam National Park usually closes Feb–Mar for the tahr calving season.",
    places: [
      ["Eravikulam National Park", "Wildlife", "Home of the endangered Nilgiri tahr with grassland views of Anamudi."],
      ["Tea Museum (KDHP)", "Museum", "See how tea is processed and taste fresh brews."],
      ["Mattupetty Dam", "Lake", "Boating on the reservoir surrounded by hills."],
      ["Echo Point", "Viewpoint", "Lakeside spot famous for its natural echo."],
      ["Top Station", "Viewpoint", "Highest point on the Munnar–Kodaikanal road with views into Tamil Nadu."],
      ["Attukal Waterfalls", "Waterfall", "Scenic waterfall framed by tea-covered hills."],
      ["Kolukkumalai Sunrise", "Experience", "Jeep ride to one of the highest tea estates in the world for sunrise."],
      ["Lockhart Gap Viewpoint", "Viewpoint", "Sweeping views of valleys and the Gap Road."]
    ]
  },
  {
    id: "coorg", name: "Coorg (Kodagu)", state: "Karnataka", lat: 12.42, lng: 75.74,
    cat: ["hills", "forest"], fit: { family: 5, friends: 5, couple: 5, solo: 4 },
    best: [10, 11, 12, 1, 2, 3, 4, 5], days: [2, 3], budget: 2, remote: 0.5,
    about: "The 'Scotland of India' – coffee estates, misty hills, waterfalls and Kodava hospitality.",
    places: [
      ["Abbey Falls", "Waterfall", "Waterfall tucked inside coffee and spice plantations."],
      ["Raja's Seat", "Viewpoint", "Garden viewpoint in Madikeri, best at sunset."],
      ["Dubare Elephant Camp", "Wildlife", "Watch elephants being bathed and fed on the Kaveri river bank."],
      ["Namdroling Monastery, Bylakuppe", "Culture", "The 'Golden Temple' – one of the largest Tibetan settlements in India."],
      ["Talacauvery", "Temple", "Origin of the River Kaveri on the Brahmagiri hills."],
      ["Mandalpatti Peak", "Adventure", "Jeep ride and short trek to a grassy peak above the clouds."],
      ["Iruppu Falls", "Waterfall", "Waterfall in the Brahmagiri range near Nagarhole."],
      ["Coffee Plantation Walk", "Experience", "Guided walk through a working coffee estate with tasting."]
    ]
  },
  {
    id: "chikmagalur", name: "Chikmagalur", state: "Karnataka", lat: 13.32, lng: 75.77,
    cat: ["hills", "forest"], fit: { family: 4, friends: 5, couple: 5, solo: 4 },
    best: [9, 10, 11, 12, 1, 2, 3], days: [2, 3], budget: 2, remote: 0.5,
    about: "Birthplace of coffee in India, with Karnataka's highest peak and lush Western Ghats trails.",
    places: [
      ["Mullayanagiri", "Viewpoint", "Highest peak in Karnataka (1,930 m) – drive up and climb the last stretch."],
      ["Baba Budangiri", "Viewpoint", "Sacred hill range where coffee was first planted in India."],
      ["Hebbe Falls", "Waterfall", "Two-tier waterfall reached by jeep through coffee estates."],
      ["Jhari (Buttermilk) Falls", "Waterfall", "Milky white falls on an off-road jeep trail."],
      ["Kudremukh National Park", "Wildlife", "Rolling grasslands and shola forest – a popular trekking area."],
      ["Belur & Halebidu", "Heritage", "Exquisitely carved 12th-century Hoysala temples."],
      ["Kalhatti Falls", "Waterfall", "Waterfall beside an ancient Veerabhadra temple."],
      ["Coffee Museum", "Museum", "Learn about coffee from bean to cup."]
    ]
  },
  {
    id: "wayanad", name: "Wayanad", state: "Kerala", lat: 11.69, lng: 76.13,
    cat: ["hills", "forest"], fit: { family: 5, friends: 5, couple: 4, solo: 4 },
    best: [10, 11, 12, 1, 2, 3, 4, 5], days: [2, 3], budget: 2, remote: 0.5,
    about: "Green highlands with prehistoric caves, a heart-shaped lake, dams and wildlife sanctuaries.",
    places: [
      ["Edakkal Caves", "Heritage", "Natural caves with Neolithic rock engravings."],
      ["Banasura Sagar Dam", "Lake", "India's largest earth dam with speed boats and islands."],
      ["Chembra Peak", "Adventure", "Trek to a heart-shaped lake (permit required)."],
      ["Soochipara Falls", "Waterfall", "Three-tiered waterfall surrounded by forest."],
      ["Pookode Lake", "Lake", "Freshwater lake with pedal boats among evergreen forests."],
      ["Muthanga Wildlife Sanctuary", "Wildlife", "Jeep safari to spot elephants, deer and bison."],
      ["Kuruva Island", "Nature", "River islands explored on bamboo rafts."],
      ["Thirunelli Temple", "Temple", "Ancient Vishnu temple in the Brahmagiri forests."]
    ]
  },
  {
    id: "yercaud", name: "Yercaud", state: "Tamil Nadu", lat: 11.78, lng: 78.21,
    cat: ["hills"], fit: { family: 5, friends: 3, couple: 4, solo: 2 },
    best: [10, 11, 12, 1, 2, 3, 4, 5, 6], days: [1, 2], budget: 1, remote: 0,
    about: "A quiet, budget-friendly hill station in the Shevaroy Hills – perfect for a short family getaway.",
    places: [
      ["Yercaud Lake", "Lake", "Boating in the heart of town."],
      ["Lady's Seat", "Viewpoint", "Views of the Salem plains and the ghat road's hairpin bends."],
      ["Pagoda Point", "Viewpoint", "Stone pyramids built by local tribes with great sunset views."],
      ["Kiliyur Falls", "Waterfall", "Seasonal 300 ft waterfall, best after the monsoon."],
      ["Shevaroy Temple", "Temple", "Cave temple on the highest point of Yercaud."],
      ["Botanical Garden & Orchidarium", "Garden", "Orchids and rare plants of the Eastern Ghats."]
    ]
  },
  {
    id: "shimla", name: "Shimla & Kufri", state: "Himachal Pradesh", lat: 31.10, lng: 77.17,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 4, solo: 3 },
    best: [3, 4, 5, 6, 10, 11, 12, 1, 2], days: [2, 3], budget: 2, remote: 0,
    about: "The former summer capital of British India – colonial architecture, pine forests and winter snow.",
    note: "Snowfall is likely between late December and February.",
    places: [
      ["The Ridge & Mall Road", "Culture", "Shimla's heart – promenades, cafés and colonial buildings."],
      ["Jakhoo Temple", "Temple", "Hilltop Hanuman temple with a 108 ft statue."],
      ["Christ Church", "Heritage", "Neo-Gothic church from 1857, a Shimla landmark."],
      ["Kufri", "Adventure", "Snow activities in winter, yak rides and Himalayan views."],
      ["Viceregal Lodge", "Heritage", "Grand Scottish-baronial building, now an institute of advanced study."],
      ["Kalka–Shimla Toy Train", "Experience", "UNESCO heritage railway with 100+ tunnels."],
      ["Chail", "Viewpoint", "Pretty town with one of the world's highest cricket grounds."],
      ["Mashobra & Naldehra", "Nature", "Apple orchards, pine forests and a historic golf course."]
    ]
  },
  {
    id: "manali", name: "Manali", state: "Himachal Pradesh", lat: 32.24, lng: 77.19,
    cat: ["hills"], fit: { family: 5, friends: 5, couple: 5, solo: 5 },
    best: [3, 4, 5, 6, 9, 10, 11, 12, 1, 2], days: [3, 5], budget: 2, remote: 0.5,
    about: "Snow-capped peaks, adventure sports and the gateway to Lahaul through the Atal Tunnel.",
    note: "Rohtang Pass is open roughly May–Oct and needs a permit; Solang & Sissu offer snow in winter.",
    places: [
      ["Hadimba Devi Temple", "Temple", "Pagoda-style wooden temple in a cedar forest."],
      ["Old Manali", "Culture", "Cafés, guesthouses and riverside walks."],
      ["Solang Valley", "Adventure", "Paragliding, ropeway, zorbing – and skiing in winter."],
      ["Atal Tunnel & Sissu", "Viewpoint", "9 km tunnel to the snowy Lahaul valley and Sissu waterfall."],
      ["Rohtang Pass", "Viewpoint", "High pass (3,978 m) with snowfields – seasonal, permit required."],
      ["Vashisht Hot Springs", "Nature", "Natural sulphur springs and an ancient temple."],
      ["Jogini Falls", "Waterfall", "Short trek from Vashisht to a sacred waterfall."],
      ["Naggar Castle", "Heritage", "15th-century castle and the Roerich art gallery."],
      ["Mall Road", "Shopping", "Shawls, woollens and local food."]
    ]
  },
  {
    id: "kasol", name: "Kasol & Parvati Valley", state: "Himachal Pradesh", lat: 32.01, lng: 77.31,
    cat: ["hills", "forest"], fit: { family: 2, friends: 5, couple: 3, solo: 5 },
    best: [3, 4, 5, 6, 9, 10, 11], days: [2, 4], budget: 1, remote: 0.5,
    about: "Backpacker favourite on the Parvati river – cafés, pine forests and classic Himalayan treks.",
    places: [
      ["Kasol Village", "Culture", "Riverside cafés and a laid-back backpacker vibe."],
      ["Manikaran Sahib", "Temple", "Gurudwara and temple beside natural hot springs."],
      ["Kheerganga Trek", "Adventure", "12 km trek to a meadow with a hot-spring pool."],
      ["Tosh Village", "Viewpoint", "Mountain village at the end of the valley with glacier views."],
      ["Chalal Trek", "Adventure", "Easy 30-minute forest walk along the river."],
      ["Pulga & Fairy Forest", "Nature", "Quiet village beside an enchanting pine forest."]
    ]
  },
  {
    id: "mussoorie", name: "Mussoorie & Landour", state: "Uttarakhand", lat: 30.46, lng: 78.07,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 3 },
    best: [3, 4, 5, 6, 9, 10, 11, 12], days: [2, 3], budget: 2, remote: 0,
    about: "The 'Queen of the Hills' – colonial charm, Himalayan views and quaint Landour lanes.",
    places: [
      ["Mall Road", "Shopping", "Bustling promenade with shops and eateries."],
      ["Kempty Falls", "Waterfall", "Popular waterfall with bathing pools."],
      ["Gun Hill", "Viewpoint", "Ropeway to the second-highest point with Himalayan views."],
      ["Lal Tibba", "Viewpoint", "Highest point in Landour – views of Bandarpunch and Kedarnath peaks."],
      ["Camel's Back Road", "Nature", "3 km walking road around a camel-shaped rock."],
      ["Landour", "Culture", "Cantonment town of bakeries, old churches and Ruskin Bond's home."],
      ["George Everest's House", "Heritage", "Restored home of the surveyor with ridge views."],
      ["Company Garden", "Garden", "Flower gardens with an artificial lake."]
    ]
  },
  {
    id: "nainital", name: "Nainital & Bhimtal", state: "Uttarakhand", lat: 29.38, lng: 79.46,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 3 },
    best: [3, 4, 5, 6, 10, 11, 12], days: [2, 3], budget: 2, remote: 0,
    about: "Lake district of the Kumaon hills – an emerald lake ringed by forested peaks.",
    places: [
      ["Naini Lake", "Lake", "Boating on the eye-shaped lake at the centre of town."],
      ["Naina Devi Temple", "Temple", "Shakti peeth on the northern shore of the lake."],
      ["Snow View Point", "Viewpoint", "Cable car to views of Nanda Devi and Trishul."],
      ["Tiffin Top", "Viewpoint", "Short hike or pony ride to a panoramic point."],
      ["Mall Road", "Shopping", "Lakeside promenade lined with shops and cafés."],
      ["Bhimtal & Sattal", "Lake", "Quieter lakes with kayaking and bird-watching."],
      ["Mukteshwar", "Viewpoint", "Cliff-side temple and orchards with Himalayan views."]
    ]
  },
  {
    id: "rishikesh", name: "Rishikesh & Haridwar", state: "Uttarakhand", lat: 30.09, lng: 78.27,
    cat: ["hills", "forest"], fit: { family: 4, friends: 5, couple: 4, solo: 5 },
    best: [9, 10, 11, 12, 1, 2, 3, 4, 5], days: [2, 3], budget: 1, remote: 0,
    about: "Yoga capital of the world on the Ganga – rafting, bridges, ashrams and evening aartis.",
    places: [
      ["Laxman Jhula & Ram Jhula", "Culture", "Iconic suspension bridges over the Ganga."],
      ["Triveni Ghat Ganga Aarti", "Culture", "Evening river ceremony with lamps and chants."],
      ["White-water Rafting, Shivpuri", "Adventure", "Grade II–IV rapids – usually Sept to June."],
      ["Beatles Ashram", "Heritage", "Graffiti-covered ashram where the Beatles stayed in 1968."],
      ["Parmarth Niketan", "Culture", "Large ashram known for yoga and aarti."],
      ["Neer Garh Waterfall", "Waterfall", "Short hike to a multi-tier waterfall."],
      ["Kunjapuri Temple Sunrise", "Viewpoint", "Hilltop temple with a Himalayan sunrise."],
      ["Har Ki Pauri, Haridwar", "Temple", "Famous ghat with a grand Ganga aarti (25 km away)."]
    ]
  },
  {
    id: "dharamshala", name: "Dharamshala & McLeod Ganj", state: "Himachal Pradesh", lat: 32.22, lng: 76.32,
    cat: ["hills", "forest"], fit: { family: 4, friends: 5, couple: 4, solo: 5 },
    best: [3, 4, 5, 6, 9, 10, 11, 12], days: [2, 4], budget: 1, remote: 0.5,
    about: "'Little Lhasa' – Tibetan culture, monasteries and Dhauladhar treks.",
    places: [
      ["Tsuglagkhang (Dalai Lama Temple)", "Culture", "Main temple complex of the Dalai Lama."],
      ["Bhagsu Falls & Temple", "Waterfall", "Short walk to a waterfall past an old Shiva temple."],
      ["Triund Trek", "Adventure", "9 km trek to a ridge facing the Dhauladhar range."],
      ["Dharamkot", "Culture", "Hippie village of cafés and yoga retreats."],
      ["Naddi Viewpoint", "Viewpoint", "Sunset over the Dhauladhar and Kangra valley."],
      ["HPCA Stadium", "Experience", "One of the world's most scenic cricket stadiums."],
      ["Norbulingka Institute", "Culture", "Tibetan art, crafts and Japanese-style gardens."],
      ["Kangra Fort", "Heritage", "One of India's oldest forts, about 20 km away."]
    ]
  },
  {
    id: "ladakh", name: "Leh–Ladakh", state: "Ladakh", lat: 34.15, lng: 77.58,
    cat: ["hills"], fit: { family: 3, friends: 5, couple: 4, solo: 5 },
    best: [5, 6, 7, 8, 9], days: [6, 8], budget: 3, remote: 1,
    about: "High-altitude desert of monasteries, turquoise lakes and the world's highest motorable passes.",
    note: "Plan a full day of acclimatisation in Leh. Most passes close in winter (Nov–Apr).",
    places: [
      ["Shanti Stupa", "Viewpoint", "White stupa with panoramic views over Leh."],
      ["Leh Palace", "Heritage", "17th-century nine-storey royal palace."],
      ["Pangong Tso", "Lake", "134 km long high-altitude lake that changes colour."],
      ["Nubra Valley via Khardung La", "Nature", "Sand dunes, Bactrian camels and Diskit Monastery."],
      ["Thiksey Monastery", "Culture", "Monastery resembling the Potala Palace."],
      ["Magnetic Hill", "Experience", "Optical-illusion slope on the Leh–Kargil road."],
      ["Hemis Monastery", "Culture", "Largest monastery in Ladakh."],
      ["Tso Moriri", "Lake", "Remote, pristine lake in the Changthang plateau."]
    ]
  },
  {
    id: "spiti", name: "Spiti Valley", state: "Himachal Pradesh", lat: 32.23, lng: 78.07,
    cat: ["hills"], fit: { family: 2, friends: 5, couple: 3, solo: 5 },
    best: [6, 7, 8, 9], days: [6, 8], budget: 2, remote: 1,
    about: "A cold mountain desert with ancient monasteries, fossil villages and moon-like landscapes.",
    note: "Roads via Kunzum Pass are typically open only June–October.",
    places: [
      ["Key Monastery", "Culture", "Iconic 1,000-year-old hilltop monastery."],
      ["Kibber", "Culture", "One of the highest villages connected by road."],
      ["Chandratal Lake", "Lake", "Crescent-shaped 'Moon Lake' at 4,300 m."],
      ["Dhankar Monastery", "Heritage", "Cliff-top monastery over the Spiti–Pin confluence."],
      ["Langza", "Culture", "Fossil village with a giant Buddha statue."],
      ["Hikkim", "Experience", "Home to one of the world's highest post offices."],
      ["Pin Valley National Park", "Wildlife", "Habitat of snow leopards and ibex."],
      ["Tabo Monastery", "Heritage", "Monastery founded in 996 AD with ancient murals."]
    ]
  },
  {
    id: "auli", name: "Auli", state: "Uttarakhand", lat: 30.53, lng: 79.57,
    cat: ["hills"], fit: { family: 4, friends: 5, couple: 4, solo: 4 },
    best: [12, 1, 2, 3, 4, 5, 6], days: [2, 3], budget: 2, remote: 1,
    about: "India's premier ski destination with sweeping views of Nanda Devi.",
    note: "Skiing season is roughly January–March.",
    places: [
      ["Auli Ski Slopes", "Adventure", "Skiing and snowboarding lessons for beginners."],
      ["Auli Ropeway", "Experience", "One of Asia's longest cable cars from Joshimath."],
      ["Gorson Bugyal", "Nature", "Alpine meadow trek through oak and conifer forests."],
      ["Auli Artificial Lake", "Lake", "One of the highest man-made lakes in the world."],
      ["Nanda Devi Viewpoint", "Viewpoint", "Unobstructed views of India's second-highest peak."],
      ["Kuari Pass Trek", "Adventure", "Popular multi-day trek with Himalayan panoramas."]
    ]
  },
  {
    id: "darjeeling", name: "Darjeeling", state: "West Bengal", lat: 27.04, lng: 88.26,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 4 },
    best: [3, 4, 5, 10, 11, 12], days: [2, 3], budget: 2, remote: 0.5,
    about: "World-famous tea, the toy train and sunrise views of Kanchenjunga.",
    places: [
      ["Tiger Hill Sunrise", "Viewpoint", "Sunrise over Kanchenjunga (and Everest on clear days)."],
      ["Darjeeling Himalayan Railway", "Experience", "UNESCO heritage toy train joyride."],
      ["Batasia Loop", "Viewpoint", "Spiral railway loop with a war memorial and garden."],
      ["Padmaja Naidu Zoo & HMI", "Museum", "Red pandas, snow leopards and the Himalayan Mountaineering Institute."],
      ["Happy Valley Tea Estate", "Experience", "Tour a tea factory and taste Darjeeling tea."],
      ["Peace Pagoda", "Culture", "Japanese Buddhist stupa with valley views."],
      ["Ghoom Monastery", "Culture", "Monastery with a 15 ft Maitreya Buddha."],
      ["Chowrasta & Mall", "Shopping", "Town square for strolls, momos and shopping."]
    ]
  },
  {
    id: "gangtok", name: "Gangtok & North Sikkim", state: "Sikkim", lat: 27.33, lng: 88.61,
    cat: ["hills"], fit: { family: 5, friends: 5, couple: 5, solo: 4 },
    best: [3, 4, 5, 10, 11, 12], days: [3, 5], budget: 2, remote: 0.5,
    about: "Clean, vibrant capital of Sikkim with glacial lakes, monasteries and snowy North Sikkim valleys.",
    note: "Tsomgo Lake, Nathu La and North Sikkim need permits – book through a registered agent.",
    places: [
      ["MG Marg", "Culture", "Pedestrian-only boulevard for food and shopping."],
      ["Tsomgo (Changu) Lake", "Lake", "Glacial lake at 3,753 m, often frozen in winter."],
      ["Nathu La Pass", "Viewpoint", "Indo-China border pass (permit, Indian nationals only)."],
      ["Rumtek Monastery", "Culture", "Largest monastery in Sikkim."],
      ["Banjhakri Falls", "Waterfall", "Waterfall within a landscaped park."],
      ["Hanuman Tok", "Viewpoint", "Temple with clear views of Kanchenjunga."],
      ["Lachung & Yumthang Valley", "Nature", "'Valley of Flowers' of North Sikkim; snow in winter."],
      ["Enchey Monastery", "Culture", "200-year-old monastery in a pine forest."]
    ]
  },
  {
    id: "shillong", name: "Shillong & Cherrapunji", state: "Meghalaya", lat: 25.57, lng: 91.88,
    cat: ["hills", "forest"], fit: { family: 5, friends: 5, couple: 5, solo: 4 },
    best: [10, 11, 12, 1, 2, 3, 4], days: [3, 4], budget: 2, remote: 0.5,
    about: "The 'Abode of Clouds' – living root bridges, crystal rivers and some of India's tallest waterfalls.",
    places: [
      ["Umiam Lake", "Lake", "Huge reservoir with water sports on the way into Shillong."],
      ["Shillong Peak", "Viewpoint", "Highest point in Shillong with city views."],
      ["Elephant Falls", "Waterfall", "Three-tiered waterfall near the city."],
      ["Double Decker Living Root Bridge", "Nature", "Two-level bridge of rubber-tree roots in Nongriat (3,500 steps)."],
      ["Nohkalikai Falls", "Waterfall", "India's tallest plunge waterfall, near Cherrapunji."],
      ["Mawlynnong", "Culture", "Often called the cleanest village in Asia."],
      ["Dawki – Umngot River", "Nature", "Boat on water so clear the boats seem to float."],
      ["Mawsmai Cave", "Nature", "Lit limestone cave with stalactites."]
    ]
  },
  {
    id: "tawang", name: "Tawang", state: "Arunachal Pradesh", lat: 27.59, lng: 91.86,
    cat: ["hills"], fit: { family: 3, friends: 5, couple: 4, solo: 5 },
    best: [3, 4, 5, 9, 10], days: [4, 6], budget: 2, remote: 1,
    about: "Remote Himalayan town with India's largest monastery and dramatic high passes.",
    note: "Indian nationals need an Inner Line Permit; Sela Pass can be snowbound in winter.",
    places: [
      ["Tawang Monastery", "Culture", "Largest monastery in India, founded in 1680."],
      ["Sela Pass", "Viewpoint", "Pass at 4,170 m with a paradise lake."],
      ["Madhuri (Sangetsar) Lake", "Lake", "Lake formed by an earthquake, with dead tree trunks."],
      ["Tawang War Memorial", "Heritage", "Memorial to soldiers of the 1962 war."],
      ["Bum La Pass", "Viewpoint", "Indo-China border pass (special permit)."],
      ["Nuranang (Jang) Falls", "Waterfall", "Powerful 100 m waterfall."]
    ]
  },
  {
    id: "kashmir", name: "Kashmir (Srinagar, Gulmarg, Pahalgam)", state: "Jammu & Kashmir", lat: 34.08, lng: 74.80,
    cat: ["hills"], fit: { family: 5, friends: 5, couple: 5, solo: 4 },
    best: [4, 5, 6, 7, 8, 9, 10, 12, 1, 2], days: [4, 6], budget: 3, remote: 0.5,
    about: "'Paradise on Earth' – houseboats on Dal Lake, Mughal gardens and snowy meadows.",
    note: "December–February is snow season in Gulmarg; the Tulip Garden blooms in April.",
    places: [
      ["Dal Lake Shikara & Houseboat", "Experience", "Shikara ride and a night on a cedar houseboat."],
      ["Mughal Gardens", "Garden", "Nishat, Shalimar and Chashme Shahi terraced gardens."],
      ["Gulmarg Gondola", "Adventure", "One of the highest cable cars in the world – skiing in winter."],
      ["Pahalgam – Betaab & Aru Valley", "Nature", "Riverside meadows and pine forests."],
      ["Sonamarg – Thajiwas Glacier", "Nature", "'Meadow of Gold' with a glacier pony ride."],
      ["Shankaracharya Temple", "Temple", "Hilltop temple overlooking Srinagar."],
      ["Indira Gandhi Tulip Garden", "Garden", "Asia's largest tulip garden (April)."]
    ]
  },
  {
    id: "mountabu", name: "Mount Abu", state: "Rajasthan", lat: 24.59, lng: 72.71,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 4, solo: 3 },
    best: [10, 11, 12, 1, 2, 3], days: [1, 2], budget: 1, remote: 0.5,
    about: "Rajasthan's only hill station – a green oasis with exquisite marble temples.",
    places: [
      ["Nakki Lake", "Lake", "Boating on the lake at the town centre."],
      ["Dilwara Jain Temples", "Temple", "Breathtaking 11th–13th century marble carvings."],
      ["Guru Shikhar", "Viewpoint", "Highest point of the Aravalli range."],
      ["Sunset Point", "Viewpoint", "Popular spot for sunsets over the plains."],
      ["Achalgarh Fort", "Heritage", "Fort and Shiva temple from the 14th century."],
      ["Toad Rock", "Nature", "Rock formation shaped like a toad, with lake views."]
    ]
  },
  {
    id: "mahabaleshwar", name: "Mahabaleshwar & Panchgani", state: "Maharashtra", lat: 17.92, lng: 73.66,
    cat: ["hills"], fit: { family: 5, friends: 4, couple: 5, solo: 3 },
    best: [10, 11, 12, 1, 2, 3, 4, 5], days: [2, 2], budget: 2, remote: 0,
    about: "Strawberry farms, valley viewpoints and Maratha forts in the Sahyadris.",
    places: [
      ["Venna Lake", "Lake", "Boating and horse rides."],
      ["Arthur's Seat", "Viewpoint", "'Queen of all points' over the Savitri valley."],
      ["Mapro Garden", "Food", "Strawberry products, fresh cream and sandwiches."],
      ["Pratapgad Fort", "Heritage", "Fort of Shivaji Maharaj's famous battle."],
      ["Table Land, Panchgani", "Viewpoint", "Second-longest volcanic plateau in Asia."],
      ["Lingmala Falls", "Waterfall", "600 ft waterfall, best after the monsoon."],
      ["Elephant's Head Point", "Viewpoint", "Cliff shaped like an elephant's head."]
    ]
  },
  {
    id: "lonavala", name: "Lonavala & Khandala", state: "Maharashtra", lat: 18.75, lng: 73.41,
    cat: ["hills"], fit: { family: 5, friends: 5, couple: 4, solo: 3 },
    best: [6, 7, 8, 9, 10, 11, 12, 1, 2], days: [1, 2], budget: 1, remote: 0,
    about: "Classic weekend escape from Mumbai and Pune – forts, caves, lakes and chikki.",
    places: [
      ["Tiger's Leap", "Viewpoint", "Cliff viewpoint with a sheer valley drop."],
      ["Bhushi Dam", "Lake", "Water flowing over steps – popular in the monsoon."],
      ["Karla & Bhaja Caves", "Heritage", "2nd-century BC Buddhist rock-cut caves."],
      ["Lohagad Fort", "Adventure", "Easy fort trek with sweeping views."],
      ["Pawna Lake", "Experience", "Lakeside camping under the stars."],
      ["Rajmachi", "Adventure", "Trek to twin forts and a fireflies hotspot (May–June)."]
    ]
  },
  {
    id: "pachmarhi", name: "Pachmarhi", state: "Madhya Pradesh", lat: 22.47, lng: 78.43,
    cat: ["hills", "forest"], fit: { family: 5, friends: 4, couple: 4, solo: 3 },
    best: [10, 11, 12, 1, 2, 3, 4, 5, 6], days: [2, 3], budget: 1, remote: 0.5,
    about: "The 'Queen of Satpura' – waterfalls, caves and forest in central India's only hill station.",
    places: [
      ["Bee Falls", "Waterfall", "Popular waterfall with natural pools."],
      ["Pandav Caves", "Heritage", "Five ancient rock-cut caves."],
      ["Dhoopgarh", "Viewpoint", "Highest point of the Satpura range – famous sunsets."],
      ["Jata Shankar Caves", "Temple", "Cave shrine with a natural Shivling."],
      ["Apsara Vihar", "Waterfall", "Shallow pool beneath a waterfall – family friendly."],
      ["Satpura National Park Safari", "Wildlife", "Jeep safari for leopards, bison and birds."],
      ["Duchess Falls", "Waterfall", "Trek through forest to a three-tiered fall."]
    ]
  },
  {
    id: "araku", name: "Araku Valley", state: "Andhra Pradesh", lat: 18.33, lng: 82.87,
    cat: ["hills", "forest"], fit: { family: 5, friends: 4, couple: 4, solo: 3 },
    best: [10, 11, 12, 1, 2, 3], days: [1, 2], budget: 1, remote: 0.5,
    about: "Coffee-scented valley in the Eastern Ghats reached by a spectacular train through 50+ tunnels.",
    places: [
      ["Borra Caves", "Nature", "Million-year-old limestone caves with stalactites."],
      ["Vizag–Araku Vistadome Train", "Experience", "Glass-roof train through tunnels and bridges."],
      ["Tribal Museum", "Museum", "Life and culture of Eastern Ghats tribes."],
      ["Araku Coffee Museum", "Museum", "Taste the valley's award-winning coffee."],
      ["Padmapuram Gardens", "Garden", "Gardens with tree-top huts."],
      ["Katiki Waterfalls", "Waterfall", "Jeep ride and short hike to a waterfall."],
      ["Ananthagiri Hills", "Viewpoint", "Coffee plantations and valley views."]
    ]
  },
  {
    id: "dalhousie", name: "Dalhousie & Khajjiar", state: "Himachal Pradesh", lat: 32.54, lng: 75.97,
    cat: ["hills", "forest"], fit: { family: 5, friends: 4, couple: 5, solo: 3 },
    best: [3, 4, 5, 6, 9, 10, 11, 12], days: [2, 3], budget: 2, remote: 0.5,
    about: "Colonial-era hill town and the meadow of Khajjiar, known as India's 'mini Switzerland'.",
    places: [
      ["Khajjiar", "Nature", "Saucer-shaped meadow ringed by deodar forest."],
      ["Kalatop Wildlife Sanctuary", "Wildlife", "Forest trails with Himalayan birds."],
      ["Dainkund Peak", "Viewpoint", "Highest point near Dalhousie with 'singing hill' winds."],
      ["St. John's Church", "Heritage", "Oldest church in Dalhousie (1863)."],
      ["Panchpula", "Waterfall", "Streams and a memorial to Sardar Ajit Singh."],
      ["Chamera Lake, Chamba", "Lake", "Reservoir with boating, near historic Chamba town."]
    ]
  }
);
