UPDATE res_users SET password = '$pbkdf2-sha512$25000$WGuN8X6P8f4/hxBijLE2hg$V2hVRaEQOthlPvFYbhfgftD4MMgSIqq0.fntH5DhFKmTh/miJwlDeRDEQ2Jv4ffkqMbQXXRIz759V0r5qO8/Wg' WHERE login = 'awogonzalez@gmail.com';
UPDATE res_users SET password = '$pbkdf2-sha512$25000$WGuN8X6P8f4/hxBijLE2hg$V2hVRaEQOthlPvFYbhfgftD4MMgSIqq0.fntH5DhFKmTh/miJwlDeRDEQ2Jv4ffkqMbQXXRIz759V0r5qO8/Wg' WHERE login = 'admin';
\c pistons_demo
UPDATE res_users SET password = '$pbkdf2-sha512$25000$WGuN8X6P8f4/hxBijLE2hg$V2hVRaEQOthlPvFYbhfgftD4MMgSIqq0.fntH5DhFKmTh/miJwlDeRDEQ2Jv4ffkqMbQXXRIz759V0r5qO8/Wg' WHERE login = 'admin';
