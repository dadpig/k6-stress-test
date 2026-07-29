package com.lc.loaddemo.order;

import java.time.OffsetDateTime;
import java.util.List;

public record OrderDto(
        Long id,
        Long userId,
        long totalCents,
        String status,
        OffsetDateTime createdAt,
        List<OrderItemDto> items
) {
}
