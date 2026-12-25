package com.agrorent.backend.service;

import com.agrorent.backend.dto.EquipmentCreateRequest;
import com.agrorent.backend.dto.EquipmentResponse;
import com.agrorent.backend.dto.EquipmentSummaryRow;
import com.agrorent.backend.dto.EquipmentUpdateRequest;
import com.agrorent.backend.dto.RatingAggregate;
import com.agrorent.backend.exception.ResourceNotFoundException;
import com.agrorent.backend.exception.UnauthorizedActionException;
import com.agrorent.backend.model.Equipment;
import com.agrorent.backend.model.EquipmentImage;
import com.agrorent.backend.model.Farmer;
import com.agrorent.backend.repository.EquipmentImageRepository;
import com.agrorent.backend.repository.EquipmentRepository;
import com.agrorent.backend.repository.FarmerRepository;
import com.agrorent.backend.repository.ReviewRepository;
import com.agrorent.backend.service.impl.EquipmentServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EquipmentServiceImplTest {

    @Mock
    private EquipmentRepository equipmentRepository;

    @Mock
    private FarmerRepository farmerRepository;

    @Mock
    private ReviewRepository reviewRepository;

    @Mock
    private EquipmentImageRepository equipmentImageRepository;

    private EquipmentServiceImpl equipmentService;

    private Farmer mockFarmer1;
    private Farmer mockFarmer2;
    private Equipment mockEquipment;
    private EquipmentSummaryRow mockEquipmentRow;

    @BeforeEach
    void setUp() {
        equipmentService = new EquipmentServiceImpl(
                equipmentRepository, farmerRepository, reviewRepository, equipmentImageRepository, null, null);

        mockFarmer1 = new Farmer();
        mockFarmer1.setId(1L);
        mockFarmer1.setFullName("John Farmer");
        mockFarmer1.setEmail("john@farm.com");
        mockFarmer1.setPhone("9876543210");
        mockFarmer1.setPassword("hashedpassword");

        mockFarmer2 = new Farmer();
        mockFarmer2.setId(2L);
        mockFarmer2.setFullName("Jane Farmer");
        mockFarmer2.setEmail("jane@farm.com");
        mockFarmer2.setPhone("9876543211");
        mockFarmer2.setPassword("hashedpassword");

        mockEquipment = new Equipment();
        mockEquipment.setId(100L);
        mockEquipment.setName("John Deere Tractor");
        mockEquipment.setCategory("Tractors");
        mockEquipment.setDescription("50 HP 4WD Tractor");
        mockEquipment.setPrice(new BigDecimal("500.00"));
        mockEquipment.setPriceUnit("hour");
        mockEquipment.setBookingType("instant");
        mockEquipment.setLocation("Punjab");
        mockEquipment.setImageUrl("https://example.com/tractor.jpg");
        mockEquipment.setIsAvailable(true);
        mockEquipment.setOwner(mockFarmer1);

        mockEquipmentRow = new EquipmentSummaryRow(
                100L, "John Deere Tractor", "Tractors", "50 HP 4WD Tractor",
                new BigDecimal("500.00"), "hour", "instant", "Punjab",
                "https://example.com/tractor.jpg", true, 1L, "John Farmer", null, null
        );
    }

    @Test
    @DisplayName("Should create equipment for authenticated farmer")
    void testCreateEquipmentSuccess() {
        when(farmerRepository.findByEmail("john@farm.com")).thenReturn(Optional.of(mockFarmer1));
        when(equipmentRepository.save(any(Equipment.class))).thenAnswer(invocation -> {
            Equipment saved = invocation.getArgument(0);
            saved.setId(100L);
            return saved;
        });

        EquipmentCreateRequest request = new EquipmentCreateRequest();
        request.setName("John Deere Tractor");
        request.setCategory("Tractors");
        request.setDescription("50 HP 4WD Tractor");
        request.setPrice(new BigDecimal("500.00"));
        request.setPriceUnit("hour");
        request.setBookingType("instant");
        request.setLocation("Punjab");
        request.setImageUrl("https://example.com/tractor.jpg");

        EquipmentResponse response = equipmentService.createEquipment(request, "john@farm.com");

        assertNotNull(response);
        assertEquals(100L, response.getId());
        assertEquals("John Deere Tractor", response.getName());
        assertEquals("Tractors", response.getCategory());
        assertEquals(new BigDecimal("500.00"), response.getPrice());
        assertEquals("hour", response.getPriceUnit());
        assertEquals("instant", response.getBookingType());
        assertEquals("John Farmer", response.getOwnerName());
        assertEquals(1L, response.getOwnerId());
        assertTrue(response.getIsAvailable());

        verify(equipmentRepository).save(any(Equipment.class));
        verify(reviewRepository, never()).findRatingSummaryByEquipmentId(anyLong());
        verify(reviewRepository, never()).countByEquipmentId(anyLong());
    }

    @Test
    @DisplayName("Should throw ResourceNotFoundException when creating equipment with non-existent farmer")
    void testCreateEquipmentFarmerNotFound() {
        when(farmerRepository.findByEmail("unknown@farm.com")).thenReturn(Optional.empty());

        EquipmentCreateRequest request = new EquipmentCreateRequest();
        request.setName("Tractor");

        assertThrows(ResourceNotFoundException.class, () -> equipmentService.createEquipment(request, "unknown@farm.com"));
    }

    @Test
    @DisplayName("Should retrieve public equipment details if available")
    void testGetPublicEquipmentByIdSuccess() {
        when(equipmentRepository.findByIdProjected(100L)).thenReturn(Optional.of(mockEquipmentRow));

        EquipmentResponse response = equipmentService.getPublicEquipmentById(100L);

        assertNotNull(response);
        assertEquals(100L, response.getId());
        assertEquals("John Deere Tractor", response.getName());
    }

    @Test
    @DisplayName("Should throw ResourceNotFoundException when public listing is unavailable or missing")
    void testGetPublicEquipmentByIdNotFoundOrUnavailable() {
        when(equipmentRepository.findByIdProjected(999L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> equipmentService.getPublicEquipmentById(999L));

        EquipmentSummaryRow unavailableRow = new EquipmentSummaryRow(
                100L, "John Deere Tractor", "Tractors", "50 HP 4WD Tractor",
                new BigDecimal("500.00"), "hour", "instant", "Punjab",
                "https://example.com/tractor.jpg", false, 1L, "John Farmer", null, null
        );
        when(equipmentRepository.findByIdProjected(100L)).thenReturn(Optional.of(unavailableRow));

        assertThrows(ResourceNotFoundException.class, () -> equipmentService.getPublicEquipmentById(100L));
    }

    @Test
    @DisplayName("Should return filtered available public equipment listings")
    void testSearchPublicEquipment() {
        when(equipmentRepository.searchPublicEquipmentProjected(anyString(), anyString(), anyString()))
                .thenReturn(List.of(mockEquipmentRow));

        List<EquipmentResponse> results = equipmentService.searchPublicEquipment("Tractor", "Tractors", "Punjab");

        assertEquals(1, results.size());
        assertEquals("John Deere Tractor", results.get(0).getName());
    }

    @Test
    @DisplayName("Should return authenticated farmer's own equipment listings without redundant existsByEmail when listings exist")
    void testGetFarmerOwnEquipment() {
        when(equipmentRepository.findByOwnerEmailProjected("john@farm.com")).thenReturn(List.of(mockEquipmentRow));

        List<EquipmentResponse> results = equipmentService.getFarmerOwnEquipment("John@Farm.com");

        assertEquals(1, results.size());
        assertEquals("John Deere Tractor", results.get(0).getName());
        verify(farmerRepository, never()).existsByEmail(anyString());
    }

    @Test
    @DisplayName("Should return empty list when existing farmer has zero equipment listings")
    void testGetFarmerOwnEquipmentEmptyListExistingFarmer() {
        when(equipmentRepository.findByOwnerEmailProjected("john@farm.com")).thenReturn(Collections.emptyList());
        when(farmerRepository.existsByEmail("john@farm.com")).thenReturn(true);

        List<EquipmentResponse> results = equipmentService.getFarmerOwnEquipment("John@Farm.com");

        assertTrue(results.isEmpty());
        verify(farmerRepository).existsByEmail("john@farm.com");
    }

    @Test
    @DisplayName("Should throw ResourceNotFoundException when nonexistent farmer requests own equipment")
    void testGetFarmerOwnEquipmentEmptyListMissingFarmerThrows404() {
        when(equipmentRepository.findByOwnerEmailProjected("ghost@farm.com")).thenReturn(Collections.emptyList());
        when(farmerRepository.existsByEmail("ghost@farm.com")).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> equipmentService.getFarmerOwnEquipment("ghost@farm.com"));
        verify(farmerRepository).existsByEmail("ghost@farm.com");
    }

    @Test
    @DisplayName("Should update equipment when owner makes request")
    void testUpdateEquipmentSuccess() {
        when(equipmentRepository.findById(100L)).thenReturn(Optional.of(mockEquipment));
        when(equipmentRepository.save(any(Equipment.class))).thenReturn(mockEquipment);

        EquipmentUpdateRequest updateReq = new EquipmentUpdateRequest();
        updateReq.setName("Updated Tractor Name");
        updateReq.setCategory("Tractors");
        updateReq.setPrice(new BigDecimal("600.00"));
        updateReq.setPriceUnit("day");
        updateReq.setBookingType("request");
        updateReq.setLocation("Haryana");
        updateReq.setIsAvailable(false);

        EquipmentResponse response = equipmentService.updateEquipment(100L, updateReq, "john@farm.com");

        assertNotNull(response);
        verify(equipmentRepository).save(mockEquipment);
        assertEquals("Updated Tractor Name", mockEquipment.getName());
        assertEquals(new BigDecimal("600.00"), mockEquipment.getPrice());
        assertEquals("day", mockEquipment.getPriceUnit());
        assertEquals("request", mockEquipment.getBookingType());
        assertFalse(mockEquipment.getIsAvailable());
    }

    @Test
    @DisplayName("Should throw UnauthorizedActionException when non-owner attempts update")
    void testUpdateEquipmentNonOwnerForbidden() {
        when(equipmentRepository.findById(100L)).thenReturn(Optional.of(mockEquipment));

        EquipmentUpdateRequest updateReq = new EquipmentUpdateRequest();
        updateReq.setName("Malicious Update");

        assertThrows(UnauthorizedActionException.class, () -> equipmentService.updateEquipment(100L, updateReq, "jane@farm.com"));
        verify(equipmentRepository, never()).save(any(Equipment.class));
    }

    @Test
    @DisplayName("Should delete equipment when owner makes request")
    void testDeleteEquipmentSuccess() {
        when(equipmentRepository.findById(100L)).thenReturn(Optional.of(mockEquipment));

        equipmentService.deleteEquipment(100L, "john@farm.com");

        verify(equipmentRepository).delete(mockEquipment);
    }

    @Test
    @DisplayName("Should throw UnauthorizedActionException when non-owner attempts deletion")
    void testDeleteEquipmentNonOwnerForbidden() {
        when(equipmentRepository.findById(100L)).thenReturn(Optional.of(mockEquipment));

        assertThrows(UnauthorizedActionException.class, () -> equipmentService.deleteEquipment(100L, "jane@farm.com"));
        verify(equipmentRepository, never()).delete(any(Equipment.class));
    }

    @Test
    @DisplayName("Should populate equipment rating and review count using single aggregate query by equipment ID")
    void testEquipmentResponseIncludesEquipmentRatingAndReviewCount() {
        when(equipmentRepository.findByIdProjected(100L)).thenReturn(Optional.of(mockEquipmentRow));
        when(reviewRepository.findRatingSummaryByEquipmentId(100L)).thenReturn(new RatingAggregate(5L, 4.6666));

        EquipmentResponse response = equipmentService.getPublicEquipmentById(100L);

        assertNotNull(response);
        assertEquals(4.7, response.getRating());
        assertEquals(5L, response.getTotalReviews());
        assertEquals(4.7, response.getOwnerRating());
        assertEquals(5L, response.getOwnerTotalReviews());
        verify(reviewRepository).findRatingSummaryByEquipmentId(100L);
        verify(reviewRepository, never()).countByEquipmentId(anyLong());
        verify(reviewRepository, never()).getAverageRatingByEquipmentId(anyLong());
        verify(reviewRepository, never()).countByOwnerId(anyLong());
    }

    @Test
    @DisplayName("Should reject createEquipment with Base64 imageUrl with IllegalArgumentException")
    void testCreateEquipmentRejectsBase64ImageUrl() {
        when(farmerRepository.findByEmail("john@farm.com")).thenReturn(Optional.of(mockFarmer1));

        EquipmentCreateRequest request = new EquipmentCreateRequest();
        request.setName("John Deere Tractor");
        request.setCategory("Tractors");
        request.setPrice(new BigDecimal("500.00"));
        request.setPriceUnit("hour");
        request.setBookingType("instant");
        request.setLocation("Punjab");
        request.setImageUrl("data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP///////////////////////////////////wGBAQA");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> equipmentService.createEquipment(request, "john@farm.com"));

        assertTrue(ex.getMessage().contains("Base64-encoded images cannot be stored directly"));
        verify(equipmentRepository, never()).save(any());
    }

    @Test
    @DisplayName("Should reject createEquipment with imageUrl exceeding 500 characters")
    void testCreateEquipmentRejectsOversizedImageUrl() {
        when(farmerRepository.findByEmail("john@farm.com")).thenReturn(Optional.of(mockFarmer1));

        EquipmentCreateRequest request = new EquipmentCreateRequest();
        request.setName("John Deere Tractor");
        request.setCategory("Tractors");
        request.setPrice(new BigDecimal("500.00"));
        request.setPriceUnit("hour");
        request.setBookingType("instant");
        request.setLocation("Punjab");
        request.setImageUrl("https://example.com/images/" + "a".repeat(500) + ".jpg");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> equipmentService.createEquipment(request, "john@farm.com"));

        assertTrue(ex.getMessage().contains("exceeds the maximum limit of 500 characters"));
        verify(equipmentRepository, never()).save(any());
    }

    @Test
    @DisplayName("Should reject updateEquipment with Base64 imageUrl with IllegalArgumentException")
    void testUpdateEquipmentRejectsBase64ImageUrl() {
        when(equipmentRepository.findById(100L)).thenReturn(Optional.of(mockEquipment));

        EquipmentUpdateRequest updateReq = new EquipmentUpdateRequest();
        updateReq.setName("Updated Tractor");
        updateReq.setCategory("Tractors");
        updateReq.setPrice(new BigDecimal("600.00"));
        updateReq.setPriceUnit("day");
        updateReq.setBookingType("request");
        updateReq.setLocation("Haryana");
        updateReq.setImageUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> equipmentService.updateEquipment(100L, updateReq, "john@farm.com"));

        assertTrue(ex.getMessage().contains("Base64-encoded images cannot be stored directly"));
        verify(equipmentRepository, never()).save(any());
    }

    @Test
    @DisplayName("Should use batch rating summaries and single batched image query in searchPublicEquipment")
    void testSearchPublicEquipmentUsesBatchRatingSummaries() {
        EquipmentSummaryRow row2 = new EquipmentSummaryRow(
                200L, "Combine Harvester", "Harvesters", null,
                new BigDecimal("2500.00"), "day", "request", "Punjab",
                null, true, 1L, "John Farmer", null, null
        );

        Equipment eq1 = new Equipment();
        eq1.setId(100L);
        EquipmentImage img1 = new EquipmentImage(eq1, "https://cdn.example.com/1.jpg", 0, true);
        img1.setId(10L);

        when(equipmentRepository.searchPublicEquipmentProjected("Tractor", null, null))
                .thenReturn(List.of(mockEquipmentRow, row2));
        when(equipmentImageRepository.findByEquipmentIdInOrdered(anyCollection()))
                .thenReturn(List.of(img1));

        // Mock batch rating query: equipment 100 has 3 reviews with avg 4.33; equipment 200 has 0 reviews (not in summary rows)
        Object[] row1 = new Object[]{100L, 3L, 4.33};
        when(reviewRepository.findRatingSummariesByEquipmentIds(anyCollection()))
                .thenReturn(Collections.singletonList(row1));

        List<EquipmentResponse> responses = equipmentService.searchPublicEquipment("Tractor", null, null);

        assertNotNull(responses);
        assertEquals(2, responses.size());

        EquipmentResponse resp1 = responses.get(0);
        assertEquals(100L, resp1.getId());
        assertEquals(4.3, resp1.getRating());
        assertEquals(3L, resp1.getTotalReviews());
        assertEquals("https://cdn.example.com/1.jpg", resp1.getImageUrl());
        assertEquals(1, resp1.getImages().size());

        EquipmentResponse resp2 = responses.get(1);
        assertEquals(200L, resp2.getId());
        assertEquals(0.0, resp2.getRating());
        assertEquals(0L, resp2.getTotalReviews());

        // Crucial verification: N+1 individual methods must NOT have been called!
        verify(reviewRepository).findRatingSummariesByEquipmentIds(anyCollection());
        verify(equipmentImageRepository).findByEquipmentIdInOrdered(anyCollection());
        verify(reviewRepository, never()).countByEquipmentId(anyLong());
        verify(reviewRepository, never()).getAverageRatingByEquipmentId(anyLong());
    }

    @Test
    @DisplayName("Should propagate database failure from rating summary query instead of silently returning zero ratings")
    void testSearchPublicEquipmentPropagatesRatingQueryFailure() {
        when(equipmentRepository.searchPublicEquipmentProjected(any(), any(), any()))
                .thenReturn(List.of(mockEquipmentRow));
        when(reviewRepository.findRatingSummariesByEquipmentIds(anyCollection()))
                .thenThrow(new RuntimeException("Simulated DB failure"));

        assertThrows(RuntimeException.class, () -> equipmentService.searchPublicEquipment(null, null, null));
    }

    @Test
    @DisplayName("Should handle empty equipment list in searchPublicEquipment without querying reviews")
    void testSearchPublicEquipmentEmptyList() {
        when(equipmentRepository.searchPublicEquipmentProjected(any(), any(), any()))
                .thenReturn(List.of());

        List<EquipmentResponse> responses = equipmentService.searchPublicEquipment("Nonexistent", null, null);

        assertNotNull(responses);
        assertTrue(responses.isEmpty());
        verify(reviewRepository, never()).findRatingSummariesByEquipmentIds(anyCollection());
        verify(equipmentImageRepository, never()).findByEquipmentIdInOrdered(anyCollection());
    }

    @Test
    @DisplayName("Should use batch rating summaries in getFarmerOwnEquipment without individual N+1 review queries")
    void testGetFarmerOwnEquipmentUsesBatchRatingSummaries() {
        when(equipmentRepository.findByOwnerEmailProjected("john@farm.com")).thenReturn(List.of(mockEquipmentRow));

        Object[] row = new Object[]{100L, 5L, 4.8};
        when(reviewRepository.findRatingSummariesByEquipmentIds(anyCollection()))
                .thenReturn(Collections.singletonList(row));

        List<EquipmentResponse> responses = equipmentService.getFarmerOwnEquipment("john@farm.com");

        assertNotNull(responses);
        assertEquals(1, responses.size());
        assertEquals(4.8, responses.get(0).getRating());
        assertEquals(5L, responses.get(0).getTotalReviews());

        verify(farmerRepository, never()).existsByEmail(anyString());
        verify(reviewRepository).findRatingSummariesByEquipmentIds(anyCollection());
        verify(reviewRepository, never()).countByEquipmentId(anyLong());
        verify(reviewRepository, never()).getAverageRatingByEquipmentId(anyLong());
    }

    @Test
    @DisplayName("Should use lean findByIdProjected and single aggregate rating query in getPublicEquipmentById")
    void testGetPublicEquipmentByIdUsesFindByIdWithOwner() {
        when(equipmentRepository.findByIdProjected(100L)).thenReturn(Optional.of(mockEquipmentRow));
        when(reviewRepository.findRatingSummaryByEquipmentId(100L)).thenReturn(new RatingAggregate(1L, 5.0));

        EquipmentResponse response = equipmentService.getPublicEquipmentById(100L);

        assertNotNull(response);
        assertEquals(100L, response.getId());
        assertEquals(5.0, response.getRating());
        verify(equipmentRepository).findByIdProjected(100L);
        verify(reviewRepository).findRatingSummaryByEquipmentId(100L);
        verify(reviewRepository, never()).countByEquipmentId(anyLong());
        verify(reviewRepository, never()).getAverageRatingByEquipmentId(anyLong());
    }
}
