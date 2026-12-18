# Especificación de Seguridad Firestore (`ComandaYa`)

## 1. Invariantes de Datos
1. Todo documento de restaurante (`/restaurants/{restaurantId}`) tiene `restaurantId == request.auth.uid` y `ownerId == request.auth.uid`.
2. Ninguna subcolección (`menuItems`, `drivers`, `orders`) puede existir o modificarse sin que exista el documento padre `/restaurants/{restaurantId}` con `ownerId == request.auth.uid`.
3. Toda escritura exige autenticación verificada (`request.auth != null && request.auth.token.email_verified == true`).
4. Todo pedido (`orders`) contiene PII del cliente (`customerName`, `customerPhone`, `deliveryAddress`), por lo que `get` y `list` están estrictamente bloqueados a cualquier usuario distinto al propietario (`restaurantId == request.auth.uid && resource.data.ownerId == request.auth.uid`).
5. Al crear un pedido, el campo `nextFolio` del restaurante debe incrementarse atómicamente en el mismo `writeBatch` (`getAfter(...).data.nextFolio == get(...).data.nextFolio + 1`).
6. Los estados terminales de comanda (`delivered`, `cancelled`) bloquean transiciones de estado posteriores.

## 2. "Dirty Dozen" Payloads (Rechazados con `PERMISSION_DENIED`)
1. **Shadow Field en Orden**: Crear pedido con campo adicional `isAdminOverride: true` -> rechazado por `keys().hasOnly(...)`.
2. **Identity Spoofing**: Crear pedido bajo `/restaurants/otherUid/orders/o1` o con `ownerId: "otherUid"` -> rechazado por `restaurantId == request.auth.uid && data.ownerId == request.auth.uid`.
3. **Email No Verificado**: Intentar leer o escribir con `email_verified: false` -> rechazado por `isVerified()`.
4. **ID Poisoning**: Usar un `orderId` de 500 caracteres o con `/` o `$` -> rechazado por `isValidId()`.
5. **PII Leak por List**: Ejecutar `list` sobre `/restaurants/{otherUid}/orders` -> rechazado por `resource.data.ownerId == request.auth.uid`.
6. **Folio Bypass (Sin Batch Atómico)**: Crear un pedido sin incrementar `nextFolio` en `/restaurants/{uid}` -> rechazado por `getAfter(...)`.
7. **Timestamp Spoofing**: Crear pedido con `createdAt` distinto a `request.time` -> rechazado por `incoming().createdAt == request.time`.
8. **Mutación de Campo Inmutable**: Actualizar `folio`, `createdAt` o `ownerId` en un pedido -> rechazado por `affectedKeys().hasOnly(...)` e inmutabilidad.
9. **State Shortcutting / Reapertura Terminal**: Cambiar una comanda con `status == 'delivered'` de regreso a `'preparing'` -> rechazado por bloqueo de estado terminal.
10. **Value Poisoning en Array**: Enviar `items: []` o `items` con más de 40 elementos o primer elemento no-mapa -> rechazado por validación de lista.
11. **Precio Negativo o String Largo**: Enviar `price: -50` en `MenuItem` o `customerName` de 500 caracteres -> rechazado por límites numéricos y `.size()`.
12. **Blanket Read / Colección Sin Regla**: Acceder a `/test/connection` o cualquier ruta fuera del esquema -> rechazado por regla global deny-all (`match /{document=**}`).
