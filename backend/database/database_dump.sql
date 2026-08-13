BEGIN TRANSACTION;
CREATE TABLE alert (
    alert_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_id INTEGER NOT NULL,
    county TEXT NOT NULL,
    alert_level TEXT CHECK (
        alert_level IN ('low', 'medium', 'high', 'critical')
    ),
    message TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (disease_id) REFERENCES disease(disease_id)
);
INSERT INTO "alert" VALUES(1,1,'Nandi','critical','Monitoring to take place at Nandi County','2026-07-21 12:34:46');
CREATE TABLE disease (
    disease_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_name TEXT NOT NULL UNIQUE,
    description TEXT,
    symptoms TEXT
);
INSERT INTO "disease" VALUES(1,'Tuberculosis',NULL,NULL);
INSERT INTO "disease" VALUES(2,'Malaria','Malaria incidence per 1,000 population at risk.',NULL);
INSERT INTO "disease" VALUES(4,'HIV','HIV prevalence among adults aged 15-49 (%).',NULL);
INSERT INTO "disease" VALUES(5,'Tuberculosis incidence per 100,000 population','',NULL);
INSERT INTO "disease" VALUES(6,'Malaria incidence per 1,000 population at risk','',NULL);
INSERT INTO "disease" VALUES(7,'HIV prevalence among adults aged 15-49 (%)','',NULL);
INSERT INTO "disease" VALUES(8,'Population, total','',NULL);
INSERT INTO "disease" VALUES(9,'Population density (people per sq. km of land area)','',NULL);
INSERT INTO "disease" VALUES(10,'Urban population (% of total population)','',NULL);
INSERT INTO "disease" VALUES(11,'People using at least basic sanitation services (% of population)','',NULL);
INSERT INTO "disease" VALUES(12,'People using at least basic drinking water services (% of population)','',NULL);
INSERT INTO "disease" VALUES(13,'PM2.5 air pollution, mean annual exposure','',NULL);
CREATE TABLE disease_case (
    case_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_name TEXT NOT NULL,
    patient_age INTEGER,
    patient_gender TEXT,
    county TEXT NOT NULL,
    sub_county TEXT,
    latitude REAL,
    longitude REAL,
    date_reported TEXT NOT NULL,
    status TEXT CHECK (
        status IN ('suspected', 'confirmed', 'recovered', 'deceased')
    ),
    reported_by INTEGER,
    FOREIGN KEY (reported_by) REFERENCES users(id)
);
INSERT INTO "disease_case" VALUES(1,'Malaria',NULL,NULL,'Baringo',NULL,0.6693,35.9467,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(2,'Tuberculosis',NULL,NULL,'Baringo',NULL,0.6693,35.9467,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(3,'HIV',NULL,NULL,'Baringo',NULL,0.6693,35.9467,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(4,'Malaria',NULL,NULL,'Bomet',NULL,-0.7813,35.3416,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(5,'Tuberculosis',NULL,NULL,'Bomet',NULL,-0.7813,35.3416,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(6,'HIV',NULL,NULL,'Bomet',NULL,-0.7813,35.3416,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(7,'Malaria',NULL,NULL,'Bungoma',NULL,0.5635,34.5606,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(8,'Tuberculosis',NULL,NULL,'Bungoma',NULL,0.5635,34.5606,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(9,'HIV',NULL,NULL,'Bungoma',NULL,0.5635,34.5606,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(10,'Malaria',NULL,NULL,'Busia',NULL,0.4608,34.1115,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(11,'Tuberculosis',NULL,NULL,'Busia',NULL,0.4608,34.1115,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(12,'HIV',NULL,NULL,'Busia',NULL,0.4608,34.1115,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(13,'Malaria',NULL,NULL,'Elgeyo-Marakwet',NULL,0.8022,35.5366,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(14,'Tuberculosis',NULL,NULL,'Elgeyo-Marakwet',NULL,0.8022,35.5366,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(15,'HIV',NULL,NULL,'Elgeyo-Marakwet',NULL,0.8022,35.5366,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(16,'Malaria',NULL,NULL,'Embu',NULL,-0.5399,37.4574,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(17,'Tuberculosis',NULL,NULL,'Embu',NULL,-0.5399,37.4574,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(18,'HIV',NULL,NULL,'Embu',NULL,-0.5399,37.4574,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(19,'Malaria',NULL,NULL,'Garissa',NULL,-0.4532,39.6461,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(20,'Tuberculosis',NULL,NULL,'Garissa',NULL,-0.4532,39.6461,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(21,'HIV',NULL,NULL,'Garissa',NULL,-0.4532,39.6461,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(22,'Malaria',NULL,NULL,'Homa Bay',NULL,-0.5273,34.4571,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(23,'Tuberculosis',NULL,NULL,'Homa Bay',NULL,-0.5273,34.4571,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(24,'HIV',NULL,NULL,'Homa Bay',NULL,-0.5273,34.4571,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(25,'Malaria',NULL,NULL,'Isiolo',NULL,0.3546,37.5822,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(26,'Tuberculosis',NULL,NULL,'Isiolo',NULL,0.3546,37.5822,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(27,'HIV',NULL,NULL,'Isiolo',NULL,0.3546,37.5822,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(28,'Malaria',NULL,NULL,'Kajiado',NULL,-2.0981,36.7819,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(29,'Tuberculosis',NULL,NULL,'Kajiado',NULL,-2.0981,36.7819,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(30,'HIV',NULL,NULL,'Kajiado',NULL,-2.0981,36.7819,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(31,'Malaria',NULL,NULL,'Kakamega',NULL,0.2827,34.7519,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(32,'Tuberculosis',NULL,NULL,'Kakamega',NULL,0.2827,34.7519,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(33,'HIV',NULL,NULL,'Kakamega',NULL,0.2827,34.7519,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(34,'Malaria',NULL,NULL,'Kericho',NULL,-0.3689,35.2863,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(35,'Tuberculosis',NULL,NULL,'Kericho',NULL,-0.3689,35.2863,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(36,'HIV',NULL,NULL,'Kericho',NULL,-0.3689,35.2863,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(37,'Malaria',NULL,NULL,'Kiambu',NULL,-1.0314,36.8681,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(38,'Tuberculosis',NULL,NULL,'Kiambu',NULL,-1.0314,36.8681,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(39,'HIV',NULL,NULL,'Kiambu',NULL,-1.0314,36.8681,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(40,'Malaria',NULL,NULL,'Kilifi',NULL,-3.5107,39.9093,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(41,'Tuberculosis',NULL,NULL,'Kilifi',NULL,-3.5107,39.9093,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(42,'HIV',NULL,NULL,'Kilifi',NULL,-3.5107,39.9093,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(43,'Malaria',NULL,NULL,'Kirinyaga',NULL,-0.6591,37.3827,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(44,'Tuberculosis',NULL,NULL,'Kirinyaga',NULL,-0.6591,37.3827,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(45,'HIV',NULL,NULL,'Kirinyaga',NULL,-0.6591,37.3827,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(46,'Malaria',NULL,NULL,'Kisii',NULL,-0.6773,34.7796,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(47,'Tuberculosis',NULL,NULL,'Kisii',NULL,-0.6773,34.7796,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(48,'HIV',NULL,NULL,'Kisii',NULL,-0.6773,34.7796,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(49,'Malaria',NULL,NULL,'Kisumu',NULL,-0.0917,34.768,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(50,'Tuberculosis',NULL,NULL,'Kisumu',NULL,-0.0917,34.768,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(51,'HIV',NULL,NULL,'Kisumu',NULL,-0.0917,34.768,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(52,'Malaria',NULL,NULL,'Kitui',NULL,-1.3669,38.0106,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(53,'Tuberculosis',NULL,NULL,'Kitui',NULL,-1.3669,38.0106,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(54,'HIV',NULL,NULL,'Kitui',NULL,-1.3669,38.0106,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(55,'Malaria',NULL,NULL,'Kwale',NULL,-4.1816,39.4606,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(56,'Tuberculosis',NULL,NULL,'Kwale',NULL,-4.1816,39.4606,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(57,'HIV',NULL,NULL,'Kwale',NULL,-4.1816,39.4606,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(58,'Malaria',NULL,NULL,'Laikipia',NULL,0.3606,36.7819,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(59,'Tuberculosis',NULL,NULL,'Laikipia',NULL,0.3606,36.7819,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(60,'HIV',NULL,NULL,'Laikipia',NULL,0.3606,36.7819,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(61,'Malaria',NULL,NULL,'Lamu',NULL,-2.2696,40.902,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(62,'Tuberculosis',NULL,NULL,'Lamu',NULL,-2.2696,40.902,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(63,'HIV',NULL,NULL,'Lamu',NULL,-2.2696,40.902,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(64,'Malaria',NULL,NULL,'Machakos',NULL,-1.5177,37.2634,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(65,'Tuberculosis',NULL,NULL,'Machakos',NULL,-1.5177,37.2634,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(66,'HIV',NULL,NULL,'Machakos',NULL,-1.5177,37.2634,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(67,'Malaria',NULL,NULL,'Makueni',NULL,-2.2559,37.8937,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(68,'Tuberculosis',NULL,NULL,'Makueni',NULL,-2.2559,37.8937,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(69,'HIV',NULL,NULL,'Makueni',NULL,-2.2559,37.8937,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(70,'Malaria',NULL,NULL,'Mandera',NULL,3.9373,41.8569,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(71,'Tuberculosis',NULL,NULL,'Mandera',NULL,3.9373,41.8569,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(72,'HIV',NULL,NULL,'Mandera',NULL,3.9373,41.8569,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(73,'Malaria',NULL,NULL,'Marsabit',NULL,2.4426,37.9785,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(74,'Tuberculosis',NULL,NULL,'Marsabit',NULL,2.4426,37.9785,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(75,'HIV',NULL,NULL,'Marsabit',NULL,2.4426,37.9785,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(76,'Malaria',NULL,NULL,'Meru',NULL,0.3557,37.8088,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(77,'Tuberculosis',NULL,NULL,'Meru',NULL,0.3557,37.8088,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(78,'HIV',NULL,NULL,'Meru',NULL,0.3557,37.8088,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(79,'Malaria',NULL,NULL,'Migori',NULL,-1.0634,34.4731,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(80,'Tuberculosis',NULL,NULL,'Migori',NULL,-1.0634,34.4731,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(81,'HIV',NULL,NULL,'Migori',NULL,-1.0634,34.4731,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(82,'Malaria',NULL,NULL,'Mombasa',NULL,-4.0435,39.6682,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(83,'Tuberculosis',NULL,NULL,'Mombasa',NULL,-4.0435,39.6682,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(84,'HIV',NULL,NULL,'Mombasa',NULL,-4.0435,39.6682,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(85,'Malaria',NULL,NULL,'Muranga',NULL,-0.7839,37.04,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(86,'Tuberculosis',NULL,NULL,'Muranga',NULL,-0.7839,37.04,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(87,'HIV',NULL,NULL,'Muranga',NULL,-0.7839,37.04,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(88,'Malaria',NULL,NULL,'Nairobi',NULL,-1.2864,36.8172,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(89,'Tuberculosis',NULL,NULL,'Nairobi',NULL,-1.2864,36.8172,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(90,'HIV',NULL,NULL,'Nairobi',NULL,-1.2864,36.8172,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(91,'Malaria',NULL,NULL,'Nakuru',NULL,-0.3031,36.08,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(92,'Tuberculosis',NULL,NULL,'Nakuru',NULL,-0.3031,36.08,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(93,'HIV',NULL,NULL,'Nakuru',NULL,-0.3031,36.08,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(94,'Malaria',NULL,NULL,'Nandi',NULL,0.1836,35.1269,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(95,'Tuberculosis',NULL,NULL,'Nandi',NULL,0.1836,35.1269,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(96,'HIV',NULL,NULL,'Nandi',NULL,0.1836,35.1269,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(97,'Malaria',NULL,NULL,'Narok',NULL,-1.1041,35.8776,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(98,'Tuberculosis',NULL,NULL,'Narok',NULL,-1.1041,35.8776,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(99,'HIV',NULL,NULL,'Narok',NULL,-1.1041,35.8776,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(100,'Malaria',NULL,NULL,'Nyamira',NULL,-0.5669,34.9341,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(101,'Tuberculosis',NULL,NULL,'Nyamira',NULL,-0.5669,34.9341,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(102,'HIV',NULL,NULL,'Nyamira',NULL,-0.5669,34.9341,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(103,'Malaria',NULL,NULL,'Nyandarua',NULL,-0.397,36.522,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(104,'Tuberculosis',NULL,NULL,'Nyandarua',NULL,-0.397,36.522,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(105,'HIV',NULL,NULL,'Nyandarua',NULL,-0.397,36.522,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(106,'Malaria',NULL,NULL,'Nyeri',NULL,-0.4213,36.95,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(107,'Tuberculosis',NULL,NULL,'Nyeri',NULL,-0.4213,36.95,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(108,'HIV',NULL,NULL,'Nyeri',NULL,-0.4213,36.95,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(109,'Malaria',NULL,NULL,'Samburu',NULL,1.2155,36.9541,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(110,'Tuberculosis',NULL,NULL,'Samburu',NULL,1.2155,36.9541,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(111,'HIV',NULL,NULL,'Samburu',NULL,1.2155,36.9541,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(112,'Malaria',NULL,NULL,'Siaya',NULL,0.0626,34.2871,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(113,'Tuberculosis',NULL,NULL,'Siaya',NULL,0.0626,34.2871,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(114,'HIV',NULL,NULL,'Siaya',NULL,0.0626,34.2871,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(115,'Malaria',NULL,NULL,'Taita-Taveta',NULL,-3.3956,38.5565,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(116,'Tuberculosis',NULL,NULL,'Taita-Taveta',NULL,-3.3956,38.5565,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(117,'HIV',NULL,NULL,'Taita-Taveta',NULL,-3.3956,38.5565,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(118,'Malaria',NULL,NULL,'Tana River',NULL,-1.6518,39.6518,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(119,'Tuberculosis',NULL,NULL,'Tana River',NULL,-1.6518,39.6518,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(120,'HIV',NULL,NULL,'Tana River',NULL,-1.6518,39.6518,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(121,'Malaria',NULL,NULL,'Tharaka-Nithi',NULL,-0.2965,37.7238,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(122,'Tuberculosis',NULL,NULL,'Tharaka-Nithi',NULL,-0.2965,37.7238,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(123,'HIV',NULL,NULL,'Tharaka-Nithi',NULL,-0.2965,37.7238,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(124,'Malaria',NULL,NULL,'Trans Nzoia',NULL,1.0567,34.9507,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(125,'Tuberculosis',NULL,NULL,'Trans Nzoia',NULL,1.0567,34.9507,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(126,'HIV',NULL,NULL,'Trans Nzoia',NULL,1.0567,34.9507,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(127,'Malaria',NULL,NULL,'Turkana',NULL,3.3122,35.5658,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(128,'Tuberculosis',NULL,NULL,'Turkana',NULL,3.3122,35.5658,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(129,'HIV',NULL,NULL,'Turkana',NULL,3.3122,35.5658,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(130,'Malaria',NULL,NULL,'Uasin Gishu',NULL,0.5143,35.2698,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(131,'Tuberculosis',NULL,NULL,'Uasin Gishu',NULL,0.5143,35.2698,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(132,'HIV',NULL,NULL,'Uasin Gishu',NULL,0.5143,35.2698,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(133,'Malaria',NULL,NULL,'Vihiga',NULL,0.0768,34.725,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(134,'Tuberculosis',NULL,NULL,'Vihiga',NULL,0.0768,34.725,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(135,'HIV',NULL,NULL,'Vihiga',NULL,0.0768,34.725,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(136,'Malaria',NULL,NULL,'Wajir',NULL,1.7471,40.0573,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(137,'Tuberculosis',NULL,NULL,'Wajir',NULL,1.7471,40.0573,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(138,'HIV',NULL,NULL,'Wajir',NULL,1.7471,40.0573,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(139,'Malaria',NULL,NULL,'West Pokot',NULL,1.621,35.3905,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(140,'Tuberculosis',NULL,NULL,'West Pokot',NULL,1.621,35.3905,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(141,'HIV',NULL,NULL,'West Pokot',NULL,1.621,35.3905,'2026-07-19','confirmed',NULL);
INSERT INTO "disease_case" VALUES(142,'Malaria',NULL,NULL,'Nairobi','Embakasi',-1.2864,36.8172,'2026-07-21','confirmed',NULL);
CREATE TABLE gis_location (
    location_id INTEGER PRIMARY KEY AUTOINCREMENT,
    county TEXT NOT NULL,
    sub_county TEXT,
    ward TEXT,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL
);
INSERT INTO "gis_location" VALUES(1,'Baringo',NULL,NULL,0.6693,35.9467);
INSERT INTO "gis_location" VALUES(2,'Bomet',NULL,NULL,-0.7813,35.3416);
INSERT INTO "gis_location" VALUES(3,'Bungoma',NULL,NULL,0.5635,34.5606);
INSERT INTO "gis_location" VALUES(4,'Busia',NULL,NULL,0.4608,34.1115);
INSERT INTO "gis_location" VALUES(5,'Elgeyo-Marakwet',NULL,NULL,0.8022,35.5366);
INSERT INTO "gis_location" VALUES(6,'Embu',NULL,NULL,-0.5399,37.4574);
INSERT INTO "gis_location" VALUES(7,'Garissa',NULL,NULL,-0.4532,39.6461);
INSERT INTO "gis_location" VALUES(8,'Homa Bay',NULL,NULL,-0.5273,34.4571);
INSERT INTO "gis_location" VALUES(9,'Isiolo',NULL,NULL,0.3546,37.5822);
INSERT INTO "gis_location" VALUES(10,'Kajiado',NULL,NULL,-2.0981,36.7819);
INSERT INTO "gis_location" VALUES(11,'Kakamega',NULL,NULL,0.2827,34.7519);
INSERT INTO "gis_location" VALUES(12,'Kericho',NULL,NULL,-0.3689,35.2863);
INSERT INTO "gis_location" VALUES(13,'Kiambu',NULL,NULL,-1.0314,36.8681);
INSERT INTO "gis_location" VALUES(14,'Kilifi',NULL,NULL,-3.5107,39.9093);
INSERT INTO "gis_location" VALUES(15,'Kirinyaga',NULL,NULL,-0.6591,37.3827);
INSERT INTO "gis_location" VALUES(16,'Kisii',NULL,NULL,-0.6773,34.7796);
INSERT INTO "gis_location" VALUES(17,'Kisumu',NULL,NULL,-0.0917,34.768);
INSERT INTO "gis_location" VALUES(18,'Kitui',NULL,NULL,-1.3669,38.0106);
INSERT INTO "gis_location" VALUES(19,'Kwale',NULL,NULL,-4.1816,39.4606);
INSERT INTO "gis_location" VALUES(20,'Laikipia',NULL,NULL,0.3606,36.7819);
INSERT INTO "gis_location" VALUES(21,'Lamu',NULL,NULL,-2.2696,40.902);
INSERT INTO "gis_location" VALUES(22,'Machakos',NULL,NULL,-1.5177,37.2634);
INSERT INTO "gis_location" VALUES(23,'Makueni',NULL,NULL,-2.2559,37.8937);
INSERT INTO "gis_location" VALUES(24,'Mandera',NULL,NULL,3.9373,41.8569);
INSERT INTO "gis_location" VALUES(25,'Marsabit',NULL,NULL,2.4426,37.9785);
INSERT INTO "gis_location" VALUES(26,'Meru',NULL,NULL,0.3557,37.8088);
INSERT INTO "gis_location" VALUES(27,'Migori',NULL,NULL,-1.0634,34.4731);
INSERT INTO "gis_location" VALUES(28,'Mombasa',NULL,NULL,-4.0435,39.6682);
INSERT INTO "gis_location" VALUES(29,'Muranga',NULL,NULL,-0.7839,37.04);
INSERT INTO "gis_location" VALUES(30,'Nairobi',NULL,NULL,-1.2864,36.8172);
INSERT INTO "gis_location" VALUES(31,'Nakuru',NULL,NULL,-0.3031,36.08);
INSERT INTO "gis_location" VALUES(32,'Nandi',NULL,NULL,0.1836,35.1269);
INSERT INTO "gis_location" VALUES(33,'Narok',NULL,NULL,-1.1041,35.8776);
INSERT INTO "gis_location" VALUES(34,'Nyamira',NULL,NULL,-0.5669,34.9341);
INSERT INTO "gis_location" VALUES(35,'Nyandarua',NULL,NULL,-0.397,36.522);
INSERT INTO "gis_location" VALUES(36,'Nyeri',NULL,NULL,-0.4213,36.95);
INSERT INTO "gis_location" VALUES(37,'Samburu',NULL,NULL,1.2155,36.9541);
INSERT INTO "gis_location" VALUES(38,'Siaya',NULL,NULL,0.0626,34.2871);
INSERT INTO "gis_location" VALUES(39,'Taita-Taveta',NULL,NULL,-3.3956,38.5565);
INSERT INTO "gis_location" VALUES(40,'Tana River',NULL,NULL,-1.6518,39.6518);
INSERT INTO "gis_location" VALUES(41,'Tharaka-Nithi',NULL,NULL,-0.2965,37.7238);
INSERT INTO "gis_location" VALUES(42,'Trans Nzoia',NULL,NULL,1.0567,34.9507);
INSERT INTO "gis_location" VALUES(43,'Turkana',NULL,NULL,3.3122,35.5658);
INSERT INTO "gis_location" VALUES(44,'Uasin Gishu',NULL,NULL,0.5143,35.2698);
INSERT INTO "gis_location" VALUES(45,'Vihiga',NULL,NULL,0.0768,34.725);
INSERT INTO "gis_location" VALUES(46,'Wajir',NULL,NULL,1.7471,40.0573);
INSERT INTO "gis_location" VALUES(47,'West Pokot',NULL,NULL,1.621,35.3905);
CREATE TABLE health_facilities (
    facility_id INTEGER PRIMARY KEY AUTOINCREMENT,
    facility_name TEXT NOT NULL,
    facility_type TEXT,
    county TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    contact_phone TEXT
);
CREATE TABLE hotspot_report (
    hotspot_id INTEGER PRIMARY KEY AUTOINCREMENT,
    disease_name TEXT NOT NULL,
    county TEXT NOT NULL,
    risk_score REAL NOT NULL,
    case_count INTEGER NOT NULL DEFAULT 0,
    alert_count INTEGER NOT NULL DEFAULT 0,
    trend_signal TEXT,
    analysis TEXT NOT NULL,
    submitted_by INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (submitted_by) REFERENCES users(id)
);
INSERT INTO "hotspot_report" VALUES(1,'Tuberculosis','Busia',67.0,0,0,'stable','Busia is a hotspot for Tuberculosis: score 67.0, 0 submitted cases, 0 alerts, +1.2% forecast signal.',NULL,'2026-07-19 09:45:14');
INSERT INTO "hotspot_report" VALUES(2,'Malaria','Kisumu',70.1,0,0,'rising','Kisumu is a hotspot for Malaria: score 70.1, 0 submitted cases, 0 alerts, +9.8% forecast signal.',NULL,'2026-07-21 12:36:47');
INSERT INTO "hotspot_report" VALUES(3,'Malaria','Kericho',66.5,0,0,'rising','Kericho is a hotspot for Malaria: score 66.5, 0 submitted cases, 0 alerts, +9.3% forecast signal.',NULL,'2026-07-21 12:36:47');
INSERT INTO "hotspot_report" VALUES(4,'Malaria','Bungoma',65.7,0,0,'rising','Bungoma is a hotspot for Malaria: score 65.7, 0 submitted cases, 0 alerts, +9.1% forecast signal.',NULL,'2026-07-21 12:36:47');
INSERT INTO "hotspot_report" VALUES(5,'Malaria','Busia',65.7,0,0,'rising','Busia is a hotspot for Malaria: score 65.7, 0 submitted cases, 0 alerts, +9.1% forecast signal.',NULL,'2026-07-21 12:36:47');
INSERT INTO "hotspot_report" VALUES(6,'Malaria','Kisii',66.5,0,0,'rising','Kisii is a hotspot for Malaria: score 66.5, 0 submitted cases, 0 alerts, +9.3% forecast signal.',NULL,'2026-07-21 12:36:47');
INSERT INTO "hotspot_report" VALUES(7,'Malaria','Kisumu',70.1,0,0,'rising','Kisumu is a hotspot for Malaria: score 70.1, 0 submitted cases, 0 alerts, +9.8% forecast signal.',NULL,'2026-07-21 12:36:57');
INSERT INTO "hotspot_report" VALUES(8,'Malaria','Bungoma',65.7,0,0,'rising','Bungoma is a hotspot for Malaria: score 65.7, 0 submitted cases, 0 alerts, +9.1% forecast signal.',NULL,'2026-07-21 12:36:57');
INSERT INTO "hotspot_report" VALUES(9,'Malaria','Kericho',66.5,0,0,'rising','Kericho is a hotspot for Malaria: score 66.5, 0 submitted cases, 0 alerts, +9.3% forecast signal.',NULL,'2026-07-21 12:36:57');
INSERT INTO "hotspot_report" VALUES(10,'Malaria','Busia',65.7,0,0,'rising','Busia is a hotspot for Malaria: score 65.7, 0 submitted cases, 0 alerts, +9.1% forecast signal.',NULL,'2026-07-21 12:36:57');
INSERT INTO "hotspot_report" VALUES(11,'Malaria','Kisii',66.5,0,0,'rising','Kisii is a hotspot for Malaria: score 66.5, 0 submitted cases, 0 alerts, +9.3% forecast signal.',NULL,'2026-07-21 12:36:57');
CREATE TABLE sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
);
INSERT INTO "sessions" VALUES(1,1,'BYqsvvfN5NC0f63SaeY_lEMcPv1A_AfeK8NQF_dQ-es','2026-08-18T20:15:15.905511','2026-07-19 17:15:15');
INSERT INTO "sessions" VALUES(2,1,'K2HLwYxnOxQPaEbRIysCORywzSWglq70ePshl1-6Vwk','2026-08-19T19:13:00.514806','2026-07-20 16:13:00');
INSERT INTO "sessions" VALUES(3,2,'_3zx74Xl9-r82WKKRL1uK3AZAJo0mhaQkURwbVSkad0','2026-08-19T19:18:35.229332','2026-07-20 16:18:35');
INSERT INTO "sessions" VALUES(4,3,'9UDAsJeyRDPuMOIrpA9bqPo7MOhnD6u4_AEvjAbb4os','2026-08-19T19:19:33.962355','2026-07-20 16:19:33');
INSERT INTO "sessions" VALUES(5,4,'Hg6LLtSV9E5eKPO19_hLU1O4Fg2gxDflKVLwBA22Udc','2026-08-19T19:35:58.639527','2026-07-20 16:35:58');
INSERT INTO "sessions" VALUES(6,4,'3dc7B4_XPAL4ML1RKzsByIVd9tev8CHJ0G3usgj_joM','2026-08-20T11:33:54.183158','2026-07-21 08:33:54');
INSERT INTO "sessions" VALUES(7,2,'OJxyO1-L1-BTRQbuJv7itHaAt68dxOGboBg_zRSe0PY','2026-08-20T15:33:29.536670','2026-07-21 12:33:29');
INSERT INTO "sessions" VALUES(8,3,'BjOwZf69qnhJIru3jJst1ZiO5uvyr98X70Ds4MlWQr0','2026-08-20T15:35:34.443648','2026-07-21 12:35:34');
INSERT INTO "sessions" VALUES(9,4,'ODnpGKZbcBbBSeapp6v01Pvuegqkvayc8IcHHmkpOO0','2026-08-20T15:35:51.892425','2026-07-21 12:35:51');
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    registration_number TEXT NOT NULL UNIQUE,
    institution TEXT NOT NULL,
    county TEXT NOT NULL,
    role TEXT NOT NULL CHECK (
        role IN (
            'public_health_official',
            'epidemiologist',
            'policy_maker'
        )
    ),
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    last_login TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "users" VALUES(1,'John Doe','100200@org.go.ke','+254 112453839','GHK-100200','GeoHealth LTD','Nairobi','public_health_official','pbkdf2$3a4df7cdcccb05bec17b453b6300d7be$c0a320c52c509a17b981fdba164f6494ee1b7d18f247de0403c227a61bb6e9a5',1,NULL,'2026-07-19 17:12:40','2026-07-19 17:12:40');
INSERT INTO "users" VALUES(2,'John Doe','12345@org.go.ke','0712333445','GHK-12345','GeoHealth LTD','Kisumu','public_health_official','pbkdf2$316c5ecd2340a72c930508e365b7ffa4$2f2d596823c308d63590eea1ee3461b77dee2fcadc20175dccccf569d82072bb',1,NULL,'2026-07-20 16:18:21','2026-07-20 16:18:21');
INSERT INTO "users" VALUES(3,'Jane Doe','300400@org.go.ke','0711829179','GHK-300400','GeoHealth LTD','Mombasa','epidemiologist','pbkdf2$036958f5e6f3465bbd12ff8b236f9ab7$a8202350574144e812e84e546d9ae3ec726e1e54d479a7536fa376a78b9f260e',1,NULL,'2026-07-20 16:19:23','2026-07-20 16:19:23');
INSERT INTO "users" VALUES(4,'Julia Doe','500600@org.go.ke','0711829179','GHK-500600','GeoHealth LTD','Baringo','policy_maker','pbkdf2$a43fdc5dc6a29d931f0f360a329f603c$f2cfa63d5248143a24bbfbfe0bf56fce42a562028429d42afd7ce88dc384f408',1,NULL,'2026-07-20 16:35:41','2026-07-20 16:35:41');
DELETE FROM "sqlite_sequence";
INSERT INTO "sqlite_sequence" VALUES('disease',25);
INSERT INTO "sqlite_sequence" VALUES('hotspot_report',11);
INSERT INTO "sqlite_sequence" VALUES('gis_location',47);
INSERT INTO "sqlite_sequence" VALUES('disease_case',142);
INSERT INTO "sqlite_sequence" VALUES('users',4);
INSERT INTO "sqlite_sequence" VALUES('sessions',9);
INSERT INTO "sqlite_sequence" VALUES('alert',1);
COMMIT;
