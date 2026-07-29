package com.lc.loaddemo.order;

public record OrderItemDto(
        Long id,
        Long productId,
        int quantity,
        long priceCents
) {
}
